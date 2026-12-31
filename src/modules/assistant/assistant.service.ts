import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { EmployeeStatus, Prisma, Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.services';
import { recordAudit } from '../audit/audit-event';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import type { CreateLeaveDto } from '../leaves/dto/create-leave.dto';
import { submitLeave } from '../leaves/submit-leave';
import type { AskDto, PolicyDto } from './assistant.dto';
import { modelConfigured, policyExcerpt, searchTerms, synthesize } from './policy-search';

const HR = [Role.OWNER, Role.ADMIN, Role.HR_MANAGER] as Role[];
const requireHR = (user: AuthenticatedUser) => {
  if (!HR.includes(user.role)) throw new ForbiddenException('HR access required');
};

@Injectable()
export class AssistantService {
  constructor(private readonly prisma: PrismaService) {}

  listPolicies(user: AuthenticatedUser) {
    requireHR(user);
    return this.prisma.inTenant(user.tenantId, async tx => ({
      policies: await tx.policyDocument.findMany({
        where: { tenantId: user.tenantId, archivedAt: null },
        orderBy: { updatedAt: 'desc' }, take: 100,
      }),
    }));
  }

  async savePolicy(user: AuthenticatedUser, body: PolicyDto, id?: string) {
    requireHR(user);
    try {
      return await this.prisma.inTenant(user.tenantId, async tx => {
        const where = { id, tenantId: user.tenantId, archivedAt: null };
        if (id) {
          const result = await tx.policyDocument.updateMany({ where, data: { title: body.title, content: body.content, revision: { increment: 1 } } });
          if (result.count !== 1) throw new NotFoundException('Policy not found');
        }
        const policy = id ? await tx.policyDocument.findFirstOrThrow({ where })
          : await tx.policyDocument.create({ data: { tenantId: user.tenantId, title: body.title, content: body.content } });
        await recordAudit(tx, user, id ? 'UPDATED' : 'CREATED', 'POLICY', policy.id, ['title', 'content']);
        return { policy };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002')
        throw new ConflictException('A policy with this title already exists');
      throw error;
    }
  }

  archivePolicy(user: AuthenticatedUser, id: string) {
    requireHR(user);
    return this.prisma.inTenant(user.tenantId, async tx => {
      const result = await tx.policyDocument.updateMany({
        where: { id, tenantId: user.tenantId, archivedAt: null }, data: { archivedAt: new Date() },
      });
      if (result.count !== 1) throw new NotFoundException('Policy not found');
      await recordAudit(tx, user, 'ARCHIVED', 'POLICY', id, ['archivedAt']);
      return { message: 'Policy archived' };
    });
  }

  settings(user: AuthenticatedUser) {
    return this.prisma.inTenant(user.tenantId, async tx => {
      const tenant = await tx.tenant.findUniqueOrThrow({ where: { id: user.tenantId }, select: { assistantAiEnabled: true } });
      return { enabled: tenant.assistantAiEnabled, configured: modelConfigured() };
    });
  }

  setSettings(user: AuthenticatedUser, enabled: boolean) {
    if (user.role !== Role.OWNER) throw new ForbiddenException('Owner access required');
    return this.prisma.inTenant(user.tenantId, async tx => {
      await tx.tenant.update({ where: { id: user.tenantId }, data: { assistantAiEnabled: enabled } });
      await recordAudit(tx, user, 'UPDATED', 'TENANT', user.tenantId, ['assistantAiEnabled']);
      return { enabled, configured: modelConfigured() };
    });
  }

  async ask(user: AuthenticatedUser, body: AskDto) {
    const terms = searchTerms(body.question);
    if (!terms.length) return { answer: 'Please ask a more specific policy question.', sources: [], mode: 'extractive' };
    const query = terms.join(' OR ');
    const result = await this.prisma.inTenant(user.tenantId, async tx => {
      const policies = await tx.$queryRaw<{ id: string; title: string; content: string; revision: number }[]>`
        SELECT id, title, content, revision FROM "PolicyDocument"
        WHERE "tenantId" = ${user.tenantId}::uuid AND "archivedAt" IS NULL
          AND to_tsvector('english', title || ' ' || content) @@ websearch_to_tsquery('english', ${query})
        ORDER BY ts_rank(to_tsvector('english', title || ' ' || content), websearch_to_tsquery('english', ${query})) DESC, id
        LIMIT 3
      `;
      const tenant = body.useModel ? await tx.tenant.findUnique({ where: { id: user.tenantId }, select: { assistantAiEnabled: true } }) : null;
      return { policies, enabled: tenant?.assistantAiEnabled === true };
    });
    const sources = result.policies.map(({ id, title, content, revision }) => ({ id, title, revision, excerpt: policyExcerpt(content, terms) }));
    if (!sources.length) return { answer: 'No matching published policy was found. Ask your HR team.', sources, mode: 'extractive' };
    const useModel = body.useModel && result.enabled && modelConfigured();
    const reserved = useModel && await this.prisma.inTenant(user.tenantId, async tx => {
      const { tenantId, userId } = user;
      const limit = Number(process.env.PEOPLEOS_AI_MONTHLY_LIMIT ?? 100);
      if (!Number.isSafeInteger(limit) || limit < 1) return false;
      await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id=${tenantId}::uuid AND "assistantAiEnabled" FOR UPDATE`;
      if (!(await tx.tenant.findUnique({ where: { id: tenantId } }))?.assistantAiEnabled) return false;
      const scope = { tenantId, entityType: 'AI_USAGE', action: 'REQUESTED' };
      const now = new Date();
      const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      if (await tx.auditEvent.count({ where: { ...scope, createdAt: { gte: start } } }) >= limit) return false;
      await tx.auditEvent.create({ data: { ...scope, actorId: userId, entityId: tenantId } });
      return true;
    });
    const generated = reserved ? await synthesize(body.question, sources) : null;
    return {
      answer: generated ?? 'Relevant company policy excerpts are below. Check the source before acting.',
      sources, quotaReached: Boolean(useModel && !reserved), mode: generated ? 'generated' : 'extractive',
    };
  }

  myLeaveSummary(user: AuthenticatedUser) {
    return this.prisma.inTenant(user.tenantId, async tx => {
      const employee = await tx.employee.findFirst({ where: { tenantId: user.tenantId, userId: user.userId }, select: { id: true } });
      if (!employee) throw new NotFoundException('Employee profile not found');
      const rows = await tx.leaveRequest.groupBy({ by: ['status'], where: { tenantId: user.tenantId, employeeId: employee.id }, _count: { _all: true } });
      return { summary: rows.map(row => ({ status: row.status, count: row._count._all })) };
    });
  }

  teamSummary(user: AuthenticatedUser) {
    requireHR(user);
    return this.prisma.inTenant(user.tenantId, async tx => ({
      employees: await tx.employee.count({ where: { tenantId: user.tenantId, archivedAt: null } }),
      departments: await tx.department.count({ where: { tenantId: user.tenantId } }),
      pendingLeaves: await tx.leaveRequest.count({ where: { tenantId: user.tenantId, status: 'PENDING' } }),
    }));
  }

  createDraft(user: AuthenticatedUser, body: CreateLeaveDto) {
    if (body.startDate > body.endDate) throw new BadRequestException('Start date cannot be after end date');
    return this.prisma.inTenant(user.tenantId, async tx => {
      const employee = await tx.employee.findFirst({ where: { tenantId: user.tenantId, userId: user.userId } });
      if (!employee || employee.archivedAt || employee.status === EmployeeStatus.EXITED)
        throw new ConflictException('An active employee profile is required');
      const draft = await tx.assistantDraft.create({
        data: { tenantId: user.tenantId, userId: user.userId, leaveType: body.leaveType,
          startDate: new Date(body.startDate + 'T00:00:00Z'), endDate: new Date(body.endDate + 'T00:00:00Z'),
          reason: body.reason.trim(), expiresAt: new Date(Date.now() + 15 * 60 * 1000) },
        select: { id: true, leaveType: true, startDate: true, endDate: true, reason: true, expiresAt: true },
      });
      return { draft, message: 'Review this draft before submitting. No leave request has been created.' };
    });
  }

  confirmDraft(user: AuthenticatedUser, id: string) {
    return this.prisma.inTenant(user.tenantId, async tx => {
      const where = { id, tenantId: user.tenantId, userId: user.userId };
      const draft = await tx.assistantDraft.findFirst({ where });
      if (!draft) throw new NotFoundException('Draft not found');
      const claimed = await tx.assistantDraft.updateMany({
        where: { ...where, consumedAt: null, expiresAt: { gt: new Date() } },
        data: { consumedAt: new Date(), reason: '' },
      });
      if (claimed.count !== 1) throw new ConflictException('Draft expired or already used');
      const result = await submitLeave(tx, user, {
        leaveType: draft.leaveType, startDate: draft.startDate.toISOString().slice(0, 10),
        endDate: draft.endDate.toISOString().slice(0, 10), reason: draft.reason,
      });
      return result;
    });
  }

  discardDraft(user: AuthenticatedUser, id: string) {
    return this.prisma.inTenant(user.tenantId, async tx => {
      const result = await tx.assistantDraft.updateMany({
        where: { id, tenantId: user.tenantId, userId: user.userId, consumedAt: null },
        data: { consumedAt: new Date(), reason: '' },
      });
      if (result.count !== 1) throw new NotFoundException('Draft not found or already used');
      return { message: 'Draft discarded' };
    });
  }
}

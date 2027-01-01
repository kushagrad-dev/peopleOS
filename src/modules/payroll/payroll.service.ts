import { isDeepStrictEqual } from 'node:util';
import PDFDocument = require('pdfkit');
import { StreamableFile, BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { EmployeeStatus, PayrollStatus, Prisma, Role } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.services';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { recordAudit } from '../audit/audit-event';
import { adjustedPay, calculatePay, totalsByCurrency } from './payroll-calculation';
import { AdjustmentDto, CURRENCIES, MONTH, SalaryDto } from './payroll.dto';

const runInclude = { items: { orderBy: { employeeCode: 'asc' } } } satisfies Prisma.PayrollRunInclude;
type Run = Prisma.PayrollRunGetPayload<{ include: typeof runInclude }>;

function requirePayrollRole(user: AuthenticatedUser) {
  if (user.role !== Role.OWNER && user.role !== Role.ADMIN) throw new ForbiddenException('Payroll administration requires owner or admin access');
}
function checkPeriod(period: string) {
  if (!MONTH.test(period)) throw new BadRequestException('Use a month from 2000-01 to 2100-12');
}
function result(run: Run) {
  return { run, totals: totalsByCurrency(run.items) };
}
async function lock(tx: Prisma.TransactionClient, tenantId: string) {
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${'payroll:' + tenantId}, 0))`;
}

@Injectable()
export class PayrollService {
  constructor(private readonly prisma: PrismaService) {}

  salaries(user: AuthenticatedUser, period: string) {
    requirePayrollRole(user);
    checkPeriod(period);
    return this.prisma.inTenant(user.tenantId, async tx => {
      const employees = await this.eligible(tx, user.tenantId, period);
      const structures = await this.effectiveStructures(tx, user.tenantId, period, employees.map(e => e.id));
      const changes = await tx.payrollAdjustment.findMany({ where:{tenantId:user.tenantId,period} });
      const byEmployee = new Map(changes.map(change => [change.employeeId, change]));
      return { employees: employees.map(e => ({ ...e, adjustment:byEmployee.get(e.id), salary: structures.get(e.id) ?? null })) };
    });
  }

  adjust(user: AuthenticatedUser, employeeId: string, body: AdjustmentDto) {
    requirePayrollRole(user);
    const {tenantId}=user;
    const {period,currency,bonus,reimbursement,correction,deduction,reason}=body;
    const changes={currency,bonus,reimbursement,correction,deduction,reason,payableDays:body.payableDays??null};
    return this.prisma.inTenant(tenantId,async tx=>{
      await lock(tx,tenantId);
      const run=await tx.payrollRun.findUnique({where:{tenantId_period:{tenantId,period}},include:runInclude});
      if(run) this.requireDraft(run,run.revision);
      const salary=(await this.effectiveStructures(tx,tenantId,period,[employeeId])).get(employeeId);
      if(!salary) throw new NotFoundException('Save a salary first');
      adjustedPay(salary,body);
      const key={tenantId,employeeId,period};
      const row=await tx.payrollAdjustment.upsert({where:{tenantId_employeeId_period:key},create:{...key,...changes},update:changes});
      await tx.auditEvent.create({data:{tenantId,entityId:row.id,entityType:'PayrollAdjustment',action:'UPDATED',actorId:user.userId}});
      if(run) return this.rebuild(tx,user,run);
      return {saved:true};
    });
  }

  setSalary(user: AuthenticatedUser, employeeId: string, body: SalaryDto) {
    requirePayrollRole(user);
    checkPeriod(body.effectiveMonth);
    if (!CURRENCIES.includes(body.currency)) throw new BadRequestException('Unsupported currency');
    calculatePay(body);
    return this.prisma.inTenant(user.tenantId, async tx => {
      await lock(tx, user.tenantId);
      const employee = await tx.employee.findFirst({ where: { id: employeeId, tenantId: user.tenantId, archivedAt: null, status: { not: EmployeeStatus.EXITED } }, select: { id: true } });
      if (!employee) throw new NotFoundException('Current employee not found');
      const key = { tenantId: user.tenantId, employeeId, effectiveMonth: body.effectiveMonth };
      const data = { currency: body.currency, baseMinor: body.baseMinor, allowanceMinor: body.allowanceMinor, deductionMinor: body.deductionMinor };
      const structure = await tx.salaryStructure.upsert({ where: { tenantId_employeeId_effectiveMonth: key }, create: { ...key, ...data }, update: data });
      await recordAudit(tx, user, 'UPDATED', 'SALARY_STRUCTURE', structure.id, ['effectiveMonth', 'currency', 'baseMinor', 'allowanceMinor', 'deductionMinor']);
      return { structure };
    });
  }

  listRuns(user: AuthenticatedUser) {
    requirePayrollRole(user);
    return this.prisma.inTenant(user.tenantId, async tx => ({
      runs: await tx.payrollRun.findMany({ where: { tenantId: user.tenantId }, orderBy: { period: 'desc' }, take: 120 }),
    }));
  }

  getRun(user: AuthenticatedUser, id: string) {
    requirePayrollRole(user);
    return this.prisma.inTenant(user.tenantId, async tx => result(await this.findRun(tx, user.tenantId, id)));
  }

  preview(user: AuthenticatedUser, period: string) {
    requirePayrollRole(user);
    checkPeriod(period);
    return this.prisma.inTenant(user.tenantId, async tx => {
      await lock(tx, user.tenantId);
      const existing = await tx.payrollRun.findUnique({ where: { tenantId_period: { tenantId: user.tenantId, period } }, include: runInclude });
      if (existing) return result(existing);
      const items = await this.buildItems(tx, user.tenantId, period);
      const run = await tx.payrollRun.create({ data: { tenantId: user.tenantId, period, createdById: user.userId } });
      await tx.payrollItem.createMany({ data: items.map(item => ({ ...item, tenantId: user.tenantId, runId: run.id })) });
      await recordAudit(tx, user, 'CREATED', 'PAYROLL_RUN', run.id, ['period']);
      return result(await this.findRun(tx, user.tenantId, run.id));
    });
  }

  refresh(user: AuthenticatedUser, id: string, revision: number) {
    requirePayrollRole(user);
    return this.prisma.inTenant(user.tenantId, async tx => {
      await lock(tx, user.tenantId);
      const run = await this.findRun(tx, user.tenantId, id);
      this.requireDraft(run, revision);
      return this.rebuild(tx,user,run);
    });
  }

  private async rebuild(tx: Prisma.TransactionClient,user: AuthenticatedUser,run: Run) {
      const {id}=run;
      const items = await this.buildItems(tx, user.tenantId, run.period);
      await tx.payrollItem.deleteMany({ where: { tenantId: user.tenantId, runId: id } });
      await tx.payrollItem.createMany({ data: items.map(item => ({ ...item, tenantId: user.tenantId, runId: id })) });
      await tx.payrollRun.update({ where: { tenantId_id: { tenantId: user.tenantId, id } }, data: { revision: { increment: 1 } } });
      await recordAudit(tx, user, 'UPDATED', 'PAYROLL_RUN', id, ['revision']);
      return result(await this.findRun(tx, user.tenantId, id));
  }

  approve(user: AuthenticatedUser, id: string, revision: number) {
    requirePayrollRole(user);
    return this.prisma.inTenant(user.tenantId, async tx => {
      await lock(tx, user.tenantId);
      const run = await this.findRun(tx, user.tenantId, id);
      if (run.status === PayrollStatus.APPROVED && run.revision === revision) return result(run);
      this.requireDraft(run, revision);
      // A salary edit can leave a previously reviewed draft on the same revision.
      const current = await this.buildItems(tx, user.tenantId, run.period);
      const snapshot = new Map(run.items.map(item => [item.employeeId, item]));
      if (current.length !== snapshot.size || current.some(row => {
        const saved = snapshot.get(row.employeeId);
        return !saved || Object.entries(row).some(([field, value]) =>
          !isDeepStrictEqual(saved[field as keyof typeof saved] ?? null, value ?? null));
      })) {
        throw new ConflictException('Payroll inputs changed. Refresh the draft and review it before approving.');
      }
      await tx.payrollRun.update({ where: { tenantId_id: { tenantId: user.tenantId, id } }, data: { status: PayrollStatus.APPROVED, approvedById: user.userId, approvedAt: new Date() } });
      await recordAudit(tx, user, 'STATUS_CHANGED', 'PAYROLL_RUN', id, ['status', 'approvedAt']);
      return result(await this.findRun(tx, user.tenantId, id));
    });
  }

  async download(user: AuthenticatedUser, id: string) {
    const slip = await this.prisma.inTenant(user.tenantId, async tx => {
      const item = await tx.payrollItem.findFirst({
        where: { id, tenantId: user.tenantId, employee: { userId: user.userId }, run: { status: PayrollStatus.APPROVED } },
        include: { run: { select: { period: true } }, tenant: { select: { name: true } } },
      });
      if (!item) throw new NotFoundException('Payslip not found');
      await tx.auditEvent.create({ data: { tenantId: user.tenantId, actorId: user.userId,
        action: 'PDF_DOWNLOADED', entityType: 'PayrollItem', entityId: id } });
      return item;
    });
    const doc = new PDFDocument({ size: 'A4', margin: 55 });
    doc.fontSize(20).text(slip.tenant.name).moveDown()
      .fontSize(15).text('Reviewed payslip • ' + slip.run.period).moveDown()
      .fontSize(12).text(slip.employeeName + ' / ' + slip.employeeCode).moveDown();
    for (const [label, amount] of Object.entries({ Base: slip.baseMinor, Allowances: slip.allowanceMinor,
      Gross: slip.grossMinor, Deductions: slip.deductionMinor, 'Net pay': slip.netMinor })) {
      doc.text(label + '   ' + slip.currency + ' ' + (amount / 100).toFixed(2)).moveDown(0.5);
    }
    doc.moveDown().fontSize(10).text('Payroll preview only. No funds have been transferred.');
    doc.end();
    return new StreamableFile(doc, { type: 'application/pdf', disposition: 'attachment; filename="payslip.pdf"' });
  }

  myPayslips(user: AuthenticatedUser) {
    return this.prisma.inTenant(user.tenantId, async tx => ({
      payslips: await tx.payrollItem.findMany({
        where: { tenantId: user.tenantId, employee: { userId: user.userId }, run: { status: PayrollStatus.APPROVED } },
        include: { run: { select: { period: true, approvedAt: true } }, tenant: { select: { name: true } } },
        orderBy: { run: { period: 'desc' } }, take: 120,
      }),
    }));
  }

  private async findRun(tx: Prisma.TransactionClient, tenantId: string, id: string) {
    const run = await tx.payrollRun.findUnique({ where: { tenantId_id: { tenantId, id } }, include: runInclude });
    if (!run) throw new NotFoundException('Payroll run not found');
    return run;
  }

  private requireDraft(run: Run, revision: number) {
    if (run.status !== PayrollStatus.DRAFT || run.revision !== revision) throw new ConflictException('Payroll changed or was approved; reload the preview');
  }

  private eligible(tx: Prisma.TransactionClient, tenantId: string, period: string) {
    const [year, month] = period.split('-').map(Number);
    return tx.employee.findMany({
      where: { tenantId, archivedAt: null, status: { not: EmployeeStatus.EXITED }, OR: [
        { joiningDate: null }, { joiningDate: { lt: new Date(Date.UTC(year, month, 1)) } },
      ] }, select: { id: true, fullName: true, employeeCode: true }, orderBy: { employeeCode: 'asc' },
    });
  }

  private async effectiveStructures(tx: Prisma.TransactionClient, tenantId: string, period: string, employeeIds: string[]) {
    const rows = await tx.salaryStructure.findMany({
      where: { tenantId, employeeId: { in: employeeIds }, effectiveMonth: { lte: period } },
      orderBy: { effectiveMonth: 'desc' }, distinct: ['employeeId'],
    });
    return new Map(rows.map(row => [row.employeeId, row]));
  }

  private async buildItems(tx: Prisma.TransactionClient, tenantId: string, period: string) {
    const employees = await this.eligible(tx, tenantId, period);
    if (!employees.length) throw new ConflictException('No current employees are eligible for this preview');
    if (employees.length > 1000) throw new ConflictException('Payroll preview supports up to 1000 employees');
    const structures = await this.effectiveStructures(tx, tenantId, period, employees.map(e => e.id));
    const missing = employees.filter(e => !structures.has(e.id));
    if (missing.length) throw new ConflictException(`Configure salary for ${missing.length} eligible employee(s) before previewing`);
    const changes=await tx.payrollAdjustment.findMany({where:{tenantId,period}});
    const byEmployee = new Map(changes.map(change => [change.employeeId, change]));
    return employees.map(e => {
      const change=byEmployee.get(e.id);
      const structure = structures.get(e.id)!;
      return { employeeId: e.id, employeeName: e.fullName, employeeCode: e.employeeCode, currency: structure.currency, ...(change?adjustedPay(structure,change):calculatePay(structure)),
        adjustment:change?{bonus:change.bonus,reimbursement:change.reimbursement,deduction:change.deduction,correction:change.correction,payableDays:change.payableDays}:undefined };
    });
  }
}

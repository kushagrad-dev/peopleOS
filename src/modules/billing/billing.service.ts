import { providerConfig } from './provider-config';
import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma, Role, SubscriptionPlan, SubscriptionStatus } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.services';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';
import { BillingEventDto } from './billing.dto';
import { signEvent, verifyEvent } from './billing-signature';
import { lockSeats, PLAN_LIMITS, usage } from './entitlements';

export function sandboxEnabled() {
  return process.env.NODE_ENV !== 'production' && process.env.BILLING_SANDBOX_ENABLED === 'true'
    && (process.env.BILLING_SANDBOX_SECRET?.length ?? 0) >= 32;
}
function sandboxSecret() {
  if (!sandboxEnabled()) throw new NotFoundException('Billing sandbox is disabled');
  return process.env.BILLING_SANDBOX_SECRET!;
}

@Injectable()
export class BillingService {
  constructor(private readonly prisma: PrismaService) {}

  summary(user: AuthenticatedUser) {
    if (![Role.OWNER, Role.ADMIN].some(role => role === user.role)) throw new ForbiddenException('Billing management requires owner or admin access');
    return this.prisma.inTenant(user.tenantId, async tx => ({
      ...await usage(tx, user.tenantId), sandboxEnabled: sandboxEnabled(),
      testCheckout: !!providerConfig(),
      hasCustomer: !!(await tx.subscription.findUnique({where:{tenantId:user.tenantId},select:{providerCustomer:true}}))?.providerCustomer,
      plans: Object.entries(PLAN_LIMITS).map(([plan, seatLimit]) => ({ plan, seatLimit })),
    }));
  }

  changeSandboxPlan(user: AuthenticatedUser, plan: SubscriptionPlan) {
    if (user.role !== Role.OWNER) throw new ForbiddenException('Only the owner can change a plan');
    const secret = sandboxSecret();
    // Synthetic provider generates an authenticated event; never starts a real payment.
    return this.prisma.inTenant(user.tenantId, async tx => {
      await lockSeats(tx, user.tenantId);
      const current = await tx.subscription.findUnique({ where: { tenantId: user.tenantId } });
      const event: BillingEventDto = {
        tenantId: user.tenantId, eventId: randomUUID(), version: (current?.version ?? 0) + 1,
        plan, status: SubscriptionStatus.ACTIVE,
      };
      const raw = Buffer.from(JSON.stringify(event));
      const timestamp = String(Math.floor(Date.now() / 1000));
      verifyEvent(raw, timestamp, signEvent(raw, timestamp, secret), secret);
      await this.apply(tx, event);
      return { ...await usage(tx, user.tenantId), sandboxEnabled: true };
    });
  }

  receive(event: BillingEventDto, raw: Buffer | undefined, timestamp?: string, signature?: string) {
    verifyEvent(raw, timestamp, signature, sandboxSecret());
    return this.prisma.inTenant(event.tenantId, async tx => {
      await lockSeats(tx, event.tenantId);
      return this.apply(tx, event);
    });
  }

  private async apply(tx: Prisma.TransactionClient, event: BillingEventDto) {
    const { tenantId, eventId, version, plan, status } = event;
    const digest = createHash('sha256').update(JSON.stringify([tenantId, eventId, version, plan, status])).digest('hex');
    const existing = await tx.billingEvent.findUnique({ where: { tenantId_eventId: { tenantId, eventId } } });
    if (existing) {
      if (existing.digest !== digest) throw new ConflictException('Billing event ID already used');
      return { applied: existing.applied, duplicate: true };
    }
    if (!await tx.tenant.findUnique({ where: { id: tenantId }, select: { id: true } })) throw new NotFoundException('Workspace not found');
    const current = await tx.subscription.findUnique({ where: { tenantId } });
    const applied = version > (current?.version ?? 0);
    if (applied) await tx.subscription.upsert({
      where: { tenantId }, create: { tenantId, plan, status, version }, update: { plan, status, version },
    });
    await tx.billingEvent.create({ data: { tenantId, eventId, version, digest, applied } });
    return { applied, duplicate: false };
  }
}

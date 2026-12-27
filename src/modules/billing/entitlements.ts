import { ConflictException } from '@nestjs/common';
import { EmployeeStatus, Prisma, SubscriptionPlan, SubscriptionStatus } from '@prisma/client';

export const PLAN_LIMITS: Record<SubscriptionPlan, number> = { STARTER: 50, GROWTH: 250, SCALE: 1000 };

export function effectivePlan(plan: SubscriptionPlan, status: SubscriptionStatus) {
  return status === SubscriptionStatus.ACTIVE ? plan : SubscriptionPlan.STARTER;
}

export async function lockSeats(tx: Prisma.TransactionClient, tenantId: string) {
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${'seats:' + tenantId}, 0))`;
}

export async function usage(tx: Prisma.TransactionClient, tenantId: string) {
  const [storedSubscription, seatsUsed] = await Promise.all([
    tx.subscription.findUnique({ where: { tenantId } }),
    tx.employee.count({ where: { tenantId, archivedAt: null, status: { not: EmployeeStatus.EXITED } } }),
  ]);
  // Synthetic entitlements must never activate a live paid plan.
  const subscription = process.env.NODE_ENV === 'production' ? null : storedSubscription;
  const plan = subscription?.plan ?? SubscriptionPlan.STARTER;
  const status = subscription?.status ?? SubscriptionStatus.ACTIVE;
  const entitlement = effectivePlan(plan, status);
  return { plan, status, entitlement, seatsUsed, seatLimit: PLAN_LIMITS[entitlement], version: subscription?.version ?? 0 };
}

// Caller holds the tenant seat lock until the employee change commits.
export async function requireSeat(tx: Prisma.TransactionClient, tenantId: string) {
  const current = await usage(tx, tenantId);
  if (current.seatsUsed >= current.seatLimit) throw new ConflictException('Workspace employee seat limit reached');
}

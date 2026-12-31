import { chargeDays } from './time.controller';
import { BadRequestException, ConflictException } from '@nestjs/common';
import { EmployeeStatus, LeaveRequestStatus, LeaveType, Role, UserStatus, type Prisma } from '@prisma/client';

export const reservedStatuses = [LeaveRequestStatus.PENDING, LeaveRequestStatus.APPROVED];
const DAY = 86400000;

export function checkYear(year: number) {
  if (!Number.isInteger(year) || year < 2000 || year > 2100) {
    throw new BadRequestException('Year must be between 2000 and 2100');
  }
  return year;
}

export function daysInYear(start: Date, end: Date, year: number) {
  return Math.max(0, Math.floor((Math.min(end.getTime(), Date.UTC(year, 11, 31)) -
    Math.max(start.getTime(), Date.UTC(year, 0, 1))) / DAY) + 1);
}

// Serialize leave submissions, policy updates and decisions within each tenant.
export async function lockLeaves(tx: Prisma.TransactionClient, tenantId: string) {
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${tenantId}, 0))`;
}

export async function balances(tx: Prisma.TransactionClient, tenantId: string, employeeId: string, year: number) {
  checkYear(year);
  const [overrides, policies, requests] = await Promise.all([
    tx.employeeAllowance.findMany({ where: { tenantId, employeeId, year } }),
    tx.leavePolicy.findMany({ where: { tenantId, year } }),
    tx.leaveRequest.findMany({
      where: { tenantId, employeeId, status: { in: reservedStatuses },
        startDate: { lte: new Date(Date.UTC(year, 11, 31)) },
        endDate: { gte: new Date(Date.UTC(year, 0, 1)) } },
      select: { chargesByYear: true, leaveType: true, startDate: true, endDate: true, status: true },
    }),
  ]);
  return Object.values(LeaveType).map(leaveType => {
    const allowanceDays = overrides.find(p => p.leaveType === leaveType)?.allowanceDays ?? policies.find(p => p.leaveType === leaveType)?.allowanceDays ?? null;
    const relevant = requests.filter(r => r.leaveType === leaveType);
    const total = (status: LeaveRequestStatus) => relevant.filter(r => r.status === status)
      .reduce((sum, r) => sum + ((r.chargesByYear as Record<string, number> | null)?.[year] ?? daysInYear(r.startDate, r.endDate, year)), 0);
    const pendingDays = total(LeaveRequestStatus.PENDING);
    const approvedDays = total(LeaveRequestStatus.APPROVED);
    return { leaveType, allowanceDays, pendingDays, approvedDays,
      remainingDays: allowanceDays === null ? null : allowanceDays - pendingDays - approvedDays };
  });
}

export async function enforceBalance(tx: Prisma.TransactionClient, tenantId: string, employeeId: string,
  leaveType: LeaveType, start: Date, end: Date, region = "") {
  const first = checkYear(start.getUTCFullYear());
  const last = checkYear(end.getUTCFullYear());
  if (end.getTime() - start.getTime() >= 366 * DAY) throw new BadRequestException('Leave cannot exceed 366 calendar days');
  const chargesByYear: Record<string, number> = {};
  for (let year = first; year <= last; year++) {
    const calendar = await tx.workCalendar.findFirst({ where: { tenantId, year, region: { in: [region, ''] } },
      orderBy: [{ region: 'desc' }, { revision: 'desc' }] });
    chargesByYear[year] = chargeDays(calendar, new Date(Math.max(+start, Date.UTC(year, 0, 1))),
      new Date(Math.min(+end, Date.UTC(year, 11, 31))));
    if (leaveType === LeaveType.UNPAID) continue;
    const balance = (await balances(tx, tenantId, employeeId, year)).find(b => b.leaveType === leaveType)!;
    if (balance.remainingDays !== null && chargesByYear[year] > balance.remainingDays) {
      throw new ConflictException(`Insufficient ${leaveType} leave balance for ${year}`);
    }
  }
  const total = Object.values(chargesByYear).reduce((a,b) => a+b, 0);
  if (!total) throw new BadRequestException('Select at least one working day');
  return { chargesByYear, chargeDays: total };
}

export async function notifyReviewers(tx: Prisma.TransactionClient, tenantId: string, actorId: string,
  managerUserId: string | null, leaveId: string, event: string) {
  const recipients = await tx.user.findMany({
    where: { tenantId, status: UserStatus.ACTIVE, id: { not: actorId }, OR: [
      { role: { in: [Role.OWNER, Role.ADMIN, Role.HR_MANAGER] } },
      ...(managerUserId ? [{ id: managerUserId, role: Role.MANAGER, employee: { is: { archivedAt: null, status: { not: EmployeeStatus.EXITED } } } }] : []),
    ] }, select: { id: true },
  });
  if (recipients.length) await tx.leaveNotification.createMany({
    data: recipients.map(({ id }) => ({ tenantId, userId: id, leaveId, event })),
  });
}

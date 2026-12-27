import type { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';

export function recordAudit(
  tx: Prisma.TransactionClient,
  actor: Pick<AuthenticatedUser, 'tenantId' | 'userId'>,
  action: 'CREATED' | 'UPDATED' | 'STATUS_CHANGED' | 'ARCHIVED' | 'RESTORED',
  entityType: 'EMPLOYEE' | 'DEPARTMENT' | 'POLICY' | 'TENANT' | 'LEAVE_REQUEST' | 'LEAVE_POLICY' | 'SALARY_STRUCTURE' | 'PAYROLL_RUN',
  entityId: string,
  changedFields: string[] = [],
) {
  return tx.auditEvent.create({
    data: { tenantId: actor.tenantId, actorId: actor.userId, action, entityType, entityId, changedFields },
  });
}

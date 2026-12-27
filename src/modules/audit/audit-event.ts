import type { Prisma } from '@prisma/client';
import type { AuthenticatedUser } from '../auth/decorators/current-user.decorator';

export function recordAudit(
  tx: Prisma.TransactionClient,
  actor: AuthenticatedUser,
  action: 'CREATED' | 'UPDATED' | 'STATUS_CHANGED',
  entityType: 'EMPLOYEE' | 'DEPARTMENT',
  entityId: string,
  changedFields: string[] = [],
) {
  return tx.auditEvent.create({
    data: { tenantId: actor.tenantId, actorId: actor.userId, action, entityType, entityId, changedFields },
  });
}

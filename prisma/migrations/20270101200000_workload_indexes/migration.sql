BEGIN;
ALTER TABLE "LeaveNotification" ADD COLUMN "mailDue" TIMESTAMP(3), ADD COLUMN "mailAttempts" INTEGER NOT NULL DEFAULT 0, ADD COLUMN "mailedAt" TIMESTAMP(3);
CREATE INDEX "notification_queue" ON "LeaveNotification" ("tenantId","mailDue") WHERE "mailDue" IS NOT NULL;
CREATE INDEX "unread_notification" ON "LeaveNotification" ("tenantId","userId") WHERE "readAt" IS NULL;
CREATE INDEX "active_sessions" ON "AuthSession" ("tenantId","lastSeen") WHERE "revokedAt" IS NULL;
CREATE INDEX "audit_page" ON "AuditEvent" ("tenantId","createdAt" DESC, id DESC);
CREATE INDEX "employee_page" ON "Employee" ("tenantId","createdAt" DESC, id DESC) WHERE "archivedAt" IS NULL;
CREATE INDEX "overlap_check" ON "TimePlan" ("tenantId","employeeId","start","end") WHERE status='SCHEDULED';
COMMIT;

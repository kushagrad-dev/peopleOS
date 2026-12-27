ALTER TABLE "Employee" ADD COLUMN "managerUserId" UUID;
ALTER TABLE "Employee" ADD FOREIGN KEY ("tenantId", "managerUserId") REFERENCES "User"("tenantId", "id") ON DELETE NO ACTION ON UPDATE CASCADE;
CREATE INDEX "Employee_tenantId_managerUserId_idx" ON "Employee"("tenantId", "managerUserId");

CREATE TABLE "LeavePolicy" (
  "id" UUID PRIMARY KEY, "tenantId" UUID NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "year" INTEGER NOT NULL CHECK ("year" BETWEEN 2000 AND 2100),
  "leaveType" "LeaveType" NOT NULL CHECK ("leaveType" <> 'UNPAID'),
  "allowanceDays" INTEGER NOT NULL CHECK ("allowanceDays" BETWEEN 0 AND 366)
);
CREATE UNIQUE INDEX "LeavePolicy_tenantId_year_leaveType_key" ON "LeavePolicy"("tenantId", "year", "leaveType");

CREATE TABLE "LeaveNotification" (
  "id" UUID PRIMARY KEY, "tenantId" UUID NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "userId" UUID NOT NULL, "leaveId" UUID NOT NULL, "event" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "readAt" TIMESTAMP(3),
  FOREIGN KEY ("tenantId", "userId") REFERENCES "User"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "LeaveNotification_tenantId_userId_createdAt_idx" ON "LeaveNotification"("tenantId", "userId", "createdAt");

ALTER TABLE "LeavePolicy" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LeavePolicy" FORCE ROW LEVEL SECURITY;
CREATE POLICY leave_policy_tenant ON "LeavePolicy" USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid);
ALTER TABLE "LeaveNotification" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LeaveNotification" FORCE ROW LEVEL SECURITY;
CREATE POLICY leave_notification_tenant ON "LeaveNotification" USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'peopleos_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ON "LeavePolicy", "LeaveNotification" TO peopleos_runtime;
  END IF;
END $$;

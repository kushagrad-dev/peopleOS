BEGIN;
-- AlterTable
ALTER TABLE "User" ADD COLUMN     "backupHashes" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "otpEnabled" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "otpPendingUntil" TIMESTAMP(3),
ADD COLUMN     "otpSecret" TEXT,
ADD COLUMN     "otpStep" INTEGER;

-- AlterTable
ALTER TABLE "Invitation" ADD COLUMN     "revokedAt" TIMESTAMP(3);

-- AlterTable
ALTER TABLE "LeaveRequest" ADD COLUMN     "chargeDays" INTEGER,
ADD COLUMN     "chargesByYear" JSONB;

-- AlterTable
ALTER TABLE "AuditEvent" ADD COLUMN     "changes" JSONB;

-- AlterTable
ALTER TABLE "PolicyDocument" ADD COLUMN     "revision" INTEGER NOT NULL DEFAULT 1;

-- CreateTable
CREATE TABLE "WorkCalendar" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "year" INTEGER NOT NULL,
    "workingDays" INTEGER[],
    "holidays" TEXT[],
    "revision" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WorkCalendar_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Attendance" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "start" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "end" TIMESTAMP(3),

    CONSTRAINT "Attendance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "WorkCalendar_tenantId_year_revision_key" ON "WorkCalendar"("tenantId", "year", "revision");

-- CreateIndex
CREATE INDEX "Attendance_tenantId_employeeId_start_idx" ON "Attendance"("tenantId", "employeeId", "start");

-- AddForeignKey
ALTER TABLE "WorkCalendar" ADD CONSTRAINT "WorkCalendar_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Attendance" ADD CONSTRAINT "Attendance_tenantId_employeeId_fkey" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "Employee"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "Attendance_one_open" ON "Attendance" ("tenantId", "employeeId") WHERE "end" IS NULL;
ALTER TABLE "Attendance" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Attendance" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON "Attendance" USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true),'')::uuid);
ALTER TABLE "WorkCalendar" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WorkCalendar" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON "WorkCalendar" USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true),'')::uuid);
COMMIT;

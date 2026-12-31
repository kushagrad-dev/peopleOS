BEGIN;
-- CreateTable
CREATE TABLE "TimePlan" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "start" TIMESTAMP(3) NOT NULL,
    "end" TIMESTAMP(3) NOT NULL,
    "attendanceId" UUID,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL,

    CONSTRAINT "TimePlan_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "TimePlan_tenantId_start_idx" ON "TimePlan"("tenantId", "start");

-- AddForeignKey
ALTER TABLE "TimePlan" ADD CONSTRAINT "TimePlan_tenantId_employeeId_fkey" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "Employee"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "TimePlan" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TimePlan" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON "TimePlan" USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true),'')::uuid);
CREATE UNIQUE INDEX "pending_correction" ON "TimePlan" ("tenantId","attendanceId") WHERE status='PENDING';
COMMIT;

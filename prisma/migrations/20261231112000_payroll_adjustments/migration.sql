BEGIN;
-- AlterTable
ALTER TABLE "PayrollItem" ADD COLUMN     "adjustment" JSONB;

-- CreateTable
CREATE TABLE "PayrollAdjustment" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "period" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "bonus" INTEGER NOT NULL,
    "reimbursement" INTEGER NOT NULL,
    "correction" INTEGER NOT NULL,
    "deduction" INTEGER NOT NULL,
    "payableDays" INTEGER,
    "reason" TEXT NOT NULL,

    CONSTRAINT "PayrollAdjustment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PayrollAdjustment_tenantId_employeeId_period_key" ON "PayrollAdjustment"("tenantId", "employeeId", "period");

-- AddForeignKey
ALTER TABLE "PayrollAdjustment" ADD CONSTRAINT "PayrollAdjustment_tenantId_employeeId_fkey" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "Employee"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PayrollAdjustment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PayrollAdjustment" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON "PayrollAdjustment" USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true),'')::uuid);

COMMIT;

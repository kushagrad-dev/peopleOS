CREATE TYPE "PayrollStatus" AS ENUM ('DRAFT', 'APPROVED');
CREATE UNIQUE INDEX "Employee_tenantId_id_key" ON "Employee"("tenantId", "id");

CREATE TABLE "SalaryStructure" (
  "id" UUID PRIMARY KEY, "tenantId" UUID NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "employeeId" UUID NOT NULL, "effectiveMonth" TEXT NOT NULL CHECK ("effectiveMonth" ~ '^(20[0-9]{2}|2100)-(0[1-9]|1[0-2])$'),
  "currency" TEXT NOT NULL, "baseMinor" INTEGER NOT NULL, "allowanceMinor" INTEGER NOT NULL, "deductionMinor" INTEGER NOT NULL,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  FOREIGN KEY ("tenantId", "employeeId") REFERENCES "Employee"("tenantId", "id") ON DELETE NO ACTION ON UPDATE CASCADE,
  CHECK ("baseMinor" BETWEEN 0 AND 1000000000 AND "allowanceMinor" BETWEEN 0 AND 1000000000 AND "deductionMinor" BETWEEN 0 AND 1000000000 AND "deductionMinor" <= "baseMinor" + "allowanceMinor"), CHECK ("currency" IN ('INR','USD','EUR','GBP'))
);
CREATE UNIQUE INDEX "SalaryStructure_tenantId_employeeId_effectiveMonth_key" ON "SalaryStructure"("tenantId","employeeId","effectiveMonth");

CREATE TABLE "PayrollRun" (
  "id" UUID PRIMARY KEY, "tenantId" UUID NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "period" TEXT NOT NULL CHECK ("period" ~ '^(20[0-9]{2}|2100)-(0[1-9]|1[0-2])$'),
  "status" "PayrollStatus" NOT NULL DEFAULT 'DRAFT', "revision" INTEGER NOT NULL DEFAULT 1 CHECK ("revision" >= 1),
  "createdById" UUID NOT NULL, "approvedById" UUID, "approvedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK (("status" = 'DRAFT' AND "approvedById" IS NULL AND "approvedAt" IS NULL) OR
         ("status" = 'APPROVED' AND "approvedById" IS NOT NULL AND "approvedAt" IS NOT NULL))
);
CREATE UNIQUE INDEX "PayrollRun_tenantId_id_key" ON "PayrollRun"("tenantId", "id");
CREATE UNIQUE INDEX "PayrollRun_tenantId_period_key" ON "PayrollRun"("tenantId", "period");

CREATE TABLE "PayrollItem" (
  "id" UUID PRIMARY KEY, "tenantId" UUID NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "runId" UUID NOT NULL, "employeeId" UUID NOT NULL, "employeeName" TEXT NOT NULL, "employeeCode" TEXT NOT NULL,
  "currency" TEXT NOT NULL, "baseMinor" INTEGER NOT NULL, "allowanceMinor" INTEGER NOT NULL, "deductionMinor" INTEGER NOT NULL,
  "grossMinor" INTEGER NOT NULL, "netMinor" INTEGER NOT NULL,
  FOREIGN KEY ("tenantId", "runId") REFERENCES "PayrollRun"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE,
  FOREIGN KEY ("tenantId", "employeeId") REFERENCES "Employee"("tenantId", "id") ON DELETE NO ACTION ON UPDATE CASCADE,
  CHECK ("baseMinor" BETWEEN 0 AND 1000000000 AND "allowanceMinor" BETWEEN 0 AND 1000000000 AND "deductionMinor" BETWEEN 0 AND 1000000000 AND "deductionMinor" <= "baseMinor" + "allowanceMinor"), CHECK ("currency" IN ('INR','USD','EUR','GBP')), CHECK ("grossMinor" = "baseMinor" + "allowanceMinor" AND "netMinor" = "grossMinor" - "deductionMinor")
);
CREATE UNIQUE INDEX "PayrollItem_tenantId_runId_employeeId_key" ON "PayrollItem"("tenantId", "runId", "employeeId");
CREATE INDEX "PayrollItem_tenantId_employeeId_idx" ON "PayrollItem"("tenantId", "employeeId");

ALTER TABLE "SalaryStructure" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "SalaryStructure" FORCE ROW LEVEL SECURITY;
ALTER TABLE "PayrollRun" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PayrollRun" FORCE ROW LEVEL SECURITY;
ALTER TABLE "PayrollItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PayrollItem" FORCE ROW LEVEL SECURITY;
CREATE POLICY salary_scope ON "SalaryStructure" USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid);
CREATE POLICY payroll_run_read ON "PayrollRun" FOR SELECT USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid);
CREATE POLICY payroll_run_create ON "PayrollRun" FOR INSERT WITH CHECK ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid AND status = 'DRAFT');
CREATE POLICY payroll_run_change ON "PayrollRun" FOR UPDATE USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid AND status = 'DRAFT') WITH CHECK ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid);
CREATE POLICY payroll_item_read ON "PayrollItem" FOR SELECT USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid);
CREATE POLICY payroll_item_create ON "PayrollItem" FOR INSERT WITH CHECK ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid AND EXISTS (SELECT 1 FROM "PayrollRun" r WHERE r."tenantId" = "PayrollItem"."tenantId" AND r.id = "PayrollItem"."runId" AND r.status = 'DRAFT'));
CREATE POLICY payroll_item_remove ON "PayrollItem" FOR DELETE USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid AND EXISTS (SELECT 1 FROM "PayrollRun" r WHERE r."tenantId" = "PayrollItem"."tenantId" AND r.id = "PayrollItem"."runId" AND r.status = 'DRAFT'));
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'peopleos_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ON "SalaryStructure", "PayrollRun" TO peopleos_runtime;
    GRANT SELECT, INSERT, DELETE ON "PayrollItem" TO peopleos_runtime;
  END IF;
END $$;

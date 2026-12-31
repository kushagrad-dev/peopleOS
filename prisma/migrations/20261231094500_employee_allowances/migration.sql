BEGIN;
-- CreateTable
CREATE TABLE "EmployeeAllowance" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "year" INTEGER NOT NULL,
    "leaveType" "LeaveType" NOT NULL,
    "allowanceDays" INTEGER NOT NULL,

    CONSTRAINT "EmployeeAllowance_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "EmployeeAllowance_tenantId_employeeId_year_leaveType_key" ON "EmployeeAllowance"("tenantId", "employeeId", "year", "leaveType");

-- AddForeignKey
ALTER TABLE "EmployeeAllowance" ADD CONSTRAINT "EmployeeAllowance_tenantId_employeeId_fkey" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "Employee"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "EmployeeAllowance" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmployeeAllowance" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON "EmployeeAllowance" USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true),'')::uuid);
COMMIT;

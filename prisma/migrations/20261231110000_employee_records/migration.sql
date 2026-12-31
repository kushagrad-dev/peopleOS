BEGIN;
-- CreateTable
CREATE TABLE "EmployeeRecord" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "notes" TEXT NOT NULL,
    "due" DATE,
    "completedAt" TIMESTAMP(3),
    "file" BYTEA,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmployeeRecord_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "EmployeeRecord_tenantId_employeeId_createdAt_idx" ON "EmployeeRecord"("tenantId", "employeeId", "createdAt");

-- AddForeignKey
ALTER TABLE "EmployeeRecord" ADD CONSTRAINT "EmployeeRecord_tenantId_employeeId_fkey" FOREIGN KEY ("tenantId", "employeeId") REFERENCES "Employee"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "EmployeeRecord" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "EmployeeRecord" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_scope ON "EmployeeRecord" USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true),'')::uuid);

COMMIT;

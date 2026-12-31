ALTER TABLE "EmployeeRecord" ADD COLUMN "keyId" TEXT, ADD COLUMN "redactedAt" TIMESTAMP(3);
CREATE INDEX "EmployeeRecord_retention_idx" ON "EmployeeRecord" ("tenantId","createdAt") WHERE "redactedAt" IS NULL;

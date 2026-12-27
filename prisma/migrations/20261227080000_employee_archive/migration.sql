ALTER TABLE "Employee" ADD COLUMN "archivedAt" TIMESTAMP(3);
CREATE INDEX "Employee_tenantId_archivedAt_idx" ON "Employee"("tenantId", "archivedAt");
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_archived_requires_exited" CHECK ("archivedAt" IS NULL OR "status" = 'EXITED');

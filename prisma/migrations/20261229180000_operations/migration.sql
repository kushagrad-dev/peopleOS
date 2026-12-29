ALTER TABLE "User" ADD "preferredName" TEXT NOT NULL DEFAULT '', ADD "contactPhone" TEXT NOT NULL DEFAULT '';
ALTER TABLE "Employee" ADD "orientation" BOOLEAN NOT NULL DEFAULT false, ADD "equipment" BOOLEAN NOT NULL DEFAULT false, ADD "paperwork" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE "Correction" (
  id UUID PRIMARY KEY, "tenantId" UUID NOT NULL, "userId" UUID NOT NULL,
  day DATE NOT NULL, start TIMESTAMPTZ(3) NOT NULL, "end" TIMESTAMPTZ(3) NOT NULL,
  reason TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'Pending',
  reviewer UUID, created TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, reviewed TIMESTAMP(3),
  FOREIGN KEY ("tenantId","userId") REFERENCES "User"("tenantId",id) ON DELETE CASCADE,
  CHECK ("end" > start AND reviewer IS DISTINCT FROM "userId")
);
CREATE INDEX "Correction_tenantId_userId_day_idx" ON "Correction" ("tenantId","userId",day);
CREATE UNIQUE INDEX one_pending ON "Correction" ("tenantId","userId",day) WHERE status='Pending';
CREATE TABLE "Holiday" (
  "tenantId" UUID NOT NULL REFERENCES "Tenant"(id) ON DELETE CASCADE,
  day DATE NOT NULL, name TEXT NOT NULL, PRIMARY KEY ("tenantId",day)
);
ALTER TABLE "Correction" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Correction" FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON "Correction" USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id',true),'')::uuid);
ALTER TABLE "Holiday" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Holiday" FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON "Holiday" USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id',true),'')::uuid);
DO $$ BEGIN
 IF EXISTS (SELECT FROM pg_roles WHERE rolname='peopleos_runtime') THEN
 GRANT SELECT, INSERT, UPDATE ON "Correction" TO peopleos_runtime;
GRANT SELECT, INSERT, DELETE ON "Holiday" TO peopleos_runtime;
GRANT UPDATE ("startedAt") ON "AttendanceShift" TO peopleos_runtime;
 END IF;
END $$;

CREATE TABLE "PersonnelDate" (
  "tenantId" UUID NOT NULL, "employeeId" UUID NOT NULL,
  
  birthday TEXT, probation DATE, PRIMARY KEY ("tenantId","employeeId"),
  FOREIGN KEY ("tenantId","employeeId") REFERENCES "Employee"("tenantId",id) ON DELETE CASCADE
);

ALTER TABLE "PersonnelDate" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PersonnelDate" FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON "PersonnelDate" USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id',true),'')::uuid);
CREATE TABLE "StaffFile" (
  "tenantId" UUID NOT NULL, "employeeId" UUID NOT NULL,
  id UUID PRIMARY KEY,
  name TEXT NOT NULL, content BYTEA NOT NULL CHECK (octet_length(content) <= 2097152), created TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("tenantId","employeeId") REFERENCES "Employee"("tenantId",id) ON DELETE CASCADE
);
CREATE INDEX "StaffFile_tenantId_employeeId_idx" ON "StaffFile" ("tenantId","employeeId");
ALTER TABLE "StaffFile" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "StaffFile" FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON "StaffFile" USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id',true),'')::uuid);
CREATE TABLE "Equipment" (
  "tenantId" UUID NOT NULL, "employeeId" UUID NOT NULL,
  id UUID PRIMARY KEY,
  tag TEXT NOT NULL, label TEXT NOT NULL, issued TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, returned TIMESTAMP(3),
  FOREIGN KEY ("tenantId","employeeId") REFERENCES "Employee"("tenantId",id) ON DELETE CASCADE
);
CREATE INDEX "Equipment_tenantId_employeeId_idx" ON "Equipment" ("tenantId","employeeId");
ALTER TABLE "Equipment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Equipment" FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON "Equipment" USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id',true),'')::uuid);
CREATE TABLE "Departure" (
  "tenantId" UUID NOT NULL, "employeeId" UUID NOT NULL,
  id UUID PRIMARY KEY,
  "lastDay" DATE NOT NULL, note TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'Pending', created TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, handover BOOLEAN NOT NULL DEFAULT FALSE, access BOOLEAN NOT NULL DEFAULT FALSE, settlement BOOLEAN NOT NULL DEFAULT FALSE,
  FOREIGN KEY ("tenantId","employeeId") REFERENCES "Employee"("tenantId",id) ON DELETE CASCADE
);
CREATE INDEX "Departure_tenantId_employeeId_idx" ON "Departure" ("tenantId","employeeId");
ALTER TABLE "Departure" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Departure" FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON "Departure" USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id',true),'')::uuid);
CREATE UNIQUE INDEX outstanding_tag ON "Equipment" ("tenantId",tag) WHERE returned IS NULL;
CREATE UNIQUE INDEX current_exit ON "Departure" ("tenantId","employeeId") WHERE state IN ('Pending','Accepted');
DO $$ BEGIN
 IF EXISTS (SELECT FROM pg_roles WHERE rolname='peopleos_runtime') THEN
 GRANT SELECT, INSERT, UPDATE ON "PersonnelDate","Equipment","Departure" TO peopleos_runtime;
GRANT SELECT, INSERT, DELETE ON "StaffFile" TO peopleos_runtime;
 END IF;
END $$;

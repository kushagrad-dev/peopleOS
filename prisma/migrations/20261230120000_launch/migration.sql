CREATE TABLE "WorkspaceOption" (
 "tenantId" UUID PRIMARY KEY REFERENCES "Tenant"(id) ON DELETE CASCADE, logo TEXT, "trialEnd" TIMESTAMP(3),
 checkout TEXT, "paidThrough" TIMESTAMP(3)
);
CREATE TABLE "Feedback" (
 id UUID PRIMARY KEY, "tenantId" UUID NOT NULL, "userId" UUID NOT NULL, message TEXT NOT NULL,
 created TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY ("tenantId","userId") REFERENCES "User"("tenantId",id)
);
CREATE TABLE "Recovery" (
 "tenantId" UUID NOT NULL, "userId" UUID NOT NULL, digest TEXT NOT NULL UNIQUE, expires TIMESTAMP(3) NOT NULL,
 PRIMARY KEY ("tenantId","userId"), FOREIGN KEY ("tenantId","userId") REFERENCES "User"("tenantId",id) ON DELETE CASCADE
);
ALTER TABLE "WorkspaceOption" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WorkspaceOption" FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON "WorkspaceOption" USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id',true),'')::uuid);
ALTER TABLE "Feedback" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Feedback" FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON "Feedback" USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id',true),'')::uuid);
ALTER TABLE "Recovery" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Recovery" FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON "Recovery" USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id',true),'')::uuid);
DO $$ BEGIN IF EXISTS (SELECT FROM pg_roles WHERE rolname='peopleos_runtime') THEN
GRANT SELECT, INSERT, UPDATE ON "WorkspaceOption" TO peopleos_runtime;
GRANT SELECT, INSERT ON "Feedback" TO peopleos_runtime;
GRANT SELECT, INSERT, UPDATE, DELETE ON "Recovery" TO peopleos_runtime;
END IF; END $$;

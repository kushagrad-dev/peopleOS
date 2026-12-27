ALTER TABLE "Tenant" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Tenant" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Tenant" FOR ALL USING ("id" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid) WITH CHECK ("id" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid);

ALTER TABLE "User" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "User" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "User" FOR ALL USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid);

ALTER TABLE "Department" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Department" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Department" FOR ALL USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid);

ALTER TABLE "Employee" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Employee" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Employee" FOR ALL USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid);

ALTER TABLE "Invitation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Invitation" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Invitation" FOR ALL USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid);

ALTER TABLE "LeaveRequest" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LeaveRequest" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "LeaveRequest" FOR ALL USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid);

ALTER TABLE "AuthSession" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AuthSession" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "AuthSession" FOR ALL USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid);

-- Bootstrap lookups allow only the matching token hash and only SELECT.
CREATE POLICY invitation_token_lookup ON "Invitation" FOR SELECT
  USING ("tokenHash" = NULLIF(current_setting('peopleos.invitation_hash', true), ''));
CREATE POLICY session_token_lookup ON "AuthSession" FOR SELECT
  USING ("tokenHash" = NULLIF(current_setting('peopleos.session_hash', true), ''));

ALTER TABLE "Tenant" ADD COLUMN "assistantAiEnabled" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE "PolicyDocument" (
  "id" UUID NOT NULL PRIMARY KEY, "tenantId" UUID NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "title" TEXT NOT NULL, "content" TEXT NOT NULL, "archivedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "PolicyDocument_tenantId_title_key" ON "PolicyDocument"("tenantId", "title");
CREATE INDEX "PolicyDocument_tenantId_archivedAt_idx" ON "PolicyDocument"("tenantId", "archivedAt");
CREATE INDEX "PolicyDocument_search_idx" ON "PolicyDocument" USING GIN (to_tsvector('english', "title" || ' ' || "content")) WHERE "archivedAt" IS NULL;
CREATE TABLE "AssistantDraft" (
  "id" UUID NOT NULL PRIMARY KEY, "tenantId" UUID NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "userId" UUID NOT NULL, "leaveType" "LeaveType" NOT NULL,
  "startDate" DATE NOT NULL, "endDate" DATE NOT NULL, "reason" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL, "consumedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY ("tenantId", "userId") REFERENCES "User"("tenantId", "id") ON DELETE CASCADE ON UPDATE CASCADE,
  CHECK ("endDate" >= "startDate")
);
CREATE INDEX "AssistantDraft_tenantId_userId_expiresAt_idx" ON "AssistantDraft"("tenantId", "userId", "expiresAt");
ALTER TABLE "PolicyDocument" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "PolicyDocument" FORCE ROW LEVEL SECURITY;
CREATE POLICY policy_tenant ON "PolicyDocument" USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid);
ALTER TABLE "AssistantDraft" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AssistantDraft" FORCE ROW LEVEL SECURITY;
CREATE POLICY draft_tenant ON "AssistantDraft" USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'peopleos_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ON "PolicyDocument", "AssistantDraft" TO peopleos_runtime;
  END IF;
END $$;

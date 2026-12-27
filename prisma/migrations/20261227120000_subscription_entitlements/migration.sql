CREATE TYPE "SubscriptionPlan" AS ENUM ('STARTER', 'GROWTH', 'SCALE');
CREATE TYPE "SubscriptionStatus" AS ENUM ('ACTIVE', 'PAST_DUE', 'CANCELLED');
CREATE TABLE "Subscription" (
  "tenantId" UUID PRIMARY KEY REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "plan" "SubscriptionPlan" NOT NULL DEFAULT 'STARTER', "status" "SubscriptionStatus" NOT NULL DEFAULT 'ACTIVE',
  "version" INTEGER NOT NULL DEFAULT 0 CHECK ("version" >= 0), "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE TABLE "BillingEvent" (
  "id" UUID PRIMARY KEY, "tenantId" UUID NOT NULL REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "eventId" UUID NOT NULL, "version" INTEGER NOT NULL CHECK ("version" > 0),
  "digest" TEXT NOT NULL, "applied" BOOLEAN NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX "BillingEvent_tenantId_eventId_key" ON "BillingEvent"("tenantId", "eventId");
CREATE INDEX "BillingEvent_tenantId_createdAt_idx" ON "BillingEvent"("tenantId", "createdAt");
ALTER TABLE "Subscription" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Subscription" FORCE ROW LEVEL SECURITY;
CREATE POLICY subscription_scope ON "Subscription" USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid);
ALTER TABLE "BillingEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "BillingEvent" FORCE ROW LEVEL SECURITY;
CREATE POLICY billing_event_scope ON "BillingEvent" USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid) WITH CHECK ("tenantId" = NULLIF(current_setting('peopleos.tenant_id', true), '')::uuid);
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'peopleos_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ON "Subscription" TO peopleos_runtime;
    GRANT SELECT, INSERT ON "BillingEvent" TO peopleos_runtime;
  END IF;
END $$;

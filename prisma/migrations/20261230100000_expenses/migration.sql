CREATE TABLE "Expense" (
 id UUID PRIMARY KEY, "tenantId" UUID NOT NULL, "userId" UUID NOT NULL,
 description TEXT NOT NULL, amount INTEGER NOT NULL CHECK(amount > 0),
 spent DATE NOT NULL, receipt BYTEA NOT NULL, status TEXT NOT NULL DEFAULT 'Pending',
 reviewer UUID, reviewed TIMESTAMP(3), CHECK (reviewer IS DISTINCT FROM "userId"),
 FOREIGN KEY ("tenantId","userId") REFERENCES "User"("tenantId",id)
);
CREATE INDEX "Expense_tenantId_spent_idx" ON "Expense" ("tenantId",spent);
ALTER TABLE "Expense" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Expense" FORCE ROW LEVEL SECURITY;
CREATE POLICY scoped ON "Expense" USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id',true),'')::uuid);
DO $$ BEGIN IF EXISTS (SELECT FROM pg_roles WHERE rolname='peopleos_runtime') THEN
GRANT SELECT, INSERT, UPDATE ON "Expense" TO peopleos_runtime;
END IF; END $$;

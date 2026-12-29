CREATE TABLE "AttendanceShift" (
  "tenantId" UUID NOT NULL,
  "userId" UUID NOT NULL,
  "day" DATE NOT NULL,
  "startedAt" TIMESTAMPTZ(3) NOT NULL,
  "endedAt" TIMESTAMPTZ(3),
  PRIMARY KEY ("tenantId","userId","day"),
  FOREIGN KEY ("tenantId","userId") REFERENCES "User"("tenantId","id") ON DELETE CASCADE ON UPDATE CASCADE,
  CHECK ("endedAt" IS NULL OR "endedAt" >= "startedAt"),
  CHECK ("day" = ("startedAt" AT TIME ZONE 'Asia/Kolkata')::date)
);
CREATE UNIQUE INDEX attendance_one_open ON "AttendanceShift" ("tenantId","userId") WHERE "endedAt" IS NULL;
ALTER TABLE "AttendanceShift" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AttendanceShift" FORCE ROW LEVEL SECURITY;
CREATE POLICY attendance_scope ON "AttendanceShift"
  USING ("tenantId" = NULLIF(current_setting('peopleos.tenant_id',true),'')::uuid)
  WITH CHECK ("tenantId" = NULLIF(current_setting('peopleos.tenant_id',true),'')::uuid);
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname='peopleos_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ("endedAt") ON "AttendanceShift" TO peopleos_runtime;
  END IF;
END $$;

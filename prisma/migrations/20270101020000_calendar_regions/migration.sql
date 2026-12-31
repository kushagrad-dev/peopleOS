BEGIN;
ALTER TABLE "Employee" ADD COLUMN "region" TEXT NOT NULL DEFAULT '',
  ADD COLUMN "monthlyCredit" INTEGER NOT NULL DEFAULT 0 CHECK ("monthlyCredit" BETWEEN 0 AND 31),
  ADD COLUMN "creditStart" TEXT, ADD COLUMN "creditActor" UUID;
ALTER TABLE "WorkCalendar" ADD COLUMN "region" TEXT NOT NULL DEFAULT '';
CREATE UNIQUE INDEX "WorkCalendar_tenantId_year_region_revision_key" ON "WorkCalendar"("tenantId","year","region","revision");
DROP INDEX "WorkCalendar_tenantId_year_revision_key";
COMMIT;

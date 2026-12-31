BEGIN;
-- AlterTable
ALTER TABLE "User" ADD COLUMN     "emailNotices" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "lastDigest" TIMESTAMP(3),
ADD COLUMN     "resetHash" TEXT,
ADD COLUMN     "resetUntil" TIMESTAMP(3);



COMMIT;

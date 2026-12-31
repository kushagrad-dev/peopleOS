BEGIN;
-- CreateTable
CREATE TABLE "RequestWindow" (
    "key" TEXT NOT NULL,
    "expires" TIMESTAMP(3) NOT NULL,
    "attempts" INTEGER NOT NULL,

    CONSTRAINT "RequestWindow_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE INDEX "RequestWindow_expires_idx" ON "RequestWindow"("expires");



COMMIT;

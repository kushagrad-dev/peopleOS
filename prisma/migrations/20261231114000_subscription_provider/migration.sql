BEGIN;
-- AlterTable
ALTER TABLE "Subscription" ADD COLUMN     "checkoutKey" TEXT,
ADD COLUMN     "providerCustomer" TEXT,
ADD COLUMN     "providerSubscription" TEXT,
ADD COLUMN     "trialEnd" TIMESTAMP(3);

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_providerCustomer_key" ON "Subscription"("providerCustomer");

-- CreateIndex
CREATE UNIQUE INDEX "Subscription_providerSubscription_key" ON "Subscription"("providerSubscription");



COMMIT;

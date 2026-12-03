-- DropIndex
DROP INDEX "MerchantRate_merchantId_key";

-- CreateIndex
CREATE INDEX "MerchantRate_merchantId_minimumAmount_idx" ON "MerchantRate"("merchantId", "minimumAmount");

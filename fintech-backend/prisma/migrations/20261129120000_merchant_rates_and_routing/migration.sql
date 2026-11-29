CREATE TYPE "MerchantRateType" AS ENUM ('PERCENTAGE', 'FIXED');

CREATE TABLE "MerchantRate" (
    "id" TEXT NOT NULL,
    "merchantId" TEXT NOT NULL,
    "rateType" "MerchantRateType" NOT NULL DEFAULT 'PERCENTAGE',
    "rateValue" DECIMAL(10,2) NOT NULL,
    "description" TEXT,
    "activeFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MerchantRate_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MerchantRate_merchantId_key" ON "MerchantRate"("merchantId");
ALTER TABLE "MerchantRate" ADD CONSTRAINT "MerchantRate_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "QRConfiguration" ADD COLUMN "routingPriority" INTEGER NOT NULL DEFAULT 100;

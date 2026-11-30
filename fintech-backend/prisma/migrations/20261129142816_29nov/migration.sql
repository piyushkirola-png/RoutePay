/*
  Warnings:

  - A unique constraint covering the columns `[merchantId,name]` on the table `MerchantQR` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "Transaction" ADD COLUMN     "appliedRateType" "MerchantRateType",
ADD COLUMN     "appliedRateValue" DECIMAL(10,2),
ADD COLUMN     "fees" DECIMAL(14,2) NOT NULL DEFAULT 0;

-- CreateIndex
CREATE UNIQUE INDEX "MerchantQR_merchantId_name_key" ON "MerchantQR"("merchantId", "name");

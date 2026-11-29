-- CreateEnum
CREATE TYPE "Role" AS ENUM ('ADMIN', 'MERCHANT');

-- CreateEnum
CREATE TYPE "ActiveStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "TxnStatus" AS ENUM ('SUCCESS', 'FAILED');

-- CreateEnum
CREATE TYPE "Channel" AS ENUM ('SMS', 'EMAIL');

-- CreateEnum
CREATE TYPE "NotifStatus" AS ENUM ('RECEIVED', 'PROCESSING', 'MATCHED', 'UNMATCHED', 'NEEDS_REVIEW', 'DUPLICATE', 'IGNORED', 'PARSE_FAILED');

-- CreateEnum
CREATE TYPE "AttributionMethod" AS ENUM ('SOURCE_EXCLUSIVE', 'ALLOCATION_WINDOW');

-- CreateEnum
CREATE TYPE "Confidence" AS ENUM ('HIGH', 'MEDIUM', 'LOW');

-- CreateEnum
CREATE TYPE "AllocationStatus" AS ENUM ('ACTIVE', 'EXPIRED', 'EXHAUSTED', 'RELEASED');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "passwordHash" TEXT NOT NULL,
    "role" "Role" NOT NULL,
    "status" "ActiveStatus" NOT NULL DEFAULT 'ACTIVE',
    "merchantId" TEXT,
    "lastLoginAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Session" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "revokedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Session_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Merchant" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "status" "ActiveStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Merchant_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BusinessProfile" (
    "id" TEXT NOT NULL,
    "merchantId" TEXT NOT NULL,
    "businessName" TEXT NOT NULL,
    "businessEmail" TEXT,
    "contactNumber" TEXT,
    "address" TEXT,
    "extra" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BusinessProfile_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankAccount" (
    "id" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "bankName" TEXT NOT NULL,
    "accountLast4" TEXT NOT NULL,
    "status" "ActiveStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BankAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentSource" (
    "id" TEXT NOT NULL,
    "bankAccountId" TEXT NOT NULL,
    "vpa" TEXT NOT NULL,
    "displayName" TEXT,
    "status" "ActiveStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MerchantPaymentSource" (
    "id" TEXT NOT NULL,
    "merchantId" TEXT NOT NULL,
    "paymentSourceId" TEXT NOT NULL,
    "validFrom" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "validTo" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MerchantPaymentSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MerchantQR" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "qrIdentifier" TEXT NOT NULL,
    "merchantId" TEXT NOT NULL,
    "paymentSourceId" TEXT,
    "imageKey" TEXT NOT NULL,
    "imageSha256" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "status" "ActiveStatus" NOT NULL DEFAULT 'ACTIVE',
    "usageCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "MerchantQR_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QRConfiguration" (
    "id" TEXT NOT NULL,
    "merchantQrId" TEXT NOT NULL,
    "durationSeconds" INTEGER NOT NULL,
    "maxTransactions" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "QRConfiguration_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "QRAllocation" (
    "id" TEXT NOT NULL,
    "merchantQrId" TEXT NOT NULL,
    "merchantId" TEXT NOT NULL,
    "allocatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "maxTransactions" INTEGER NOT NULL,
    "txnCount" INTEGER NOT NULL DEFAULT 0,
    "status" "AllocationStatus" NOT NULL DEFAULT 'ACTIVE',

    CONSTRAINT "QRAllocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationSource" (
    "id" TEXT NOT NULL,
    "channel" "Channel" NOT NULL,
    "name" TEXT NOT NULL,
    "syncCursor" TEXT,
    "lastSyncAt" TIMESTAMP(3),
    "lastError" TEXT,
    "status" "ActiveStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationSource_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "NotificationParser" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "bankProvider" TEXT NOT NULL,
    "channel" "Channel" NOT NULL,
    "senderPattern" TEXT NOT NULL,
    "subjectPattern" TEXT,
    "rules" JSONB NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    "priority" INTEGER NOT NULL DEFAULT 100,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "NotificationParser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PaymentNotification" (
    "id" TEXT NOT NULL,
    "sourceId" TEXT NOT NULL,
    "channel" "Channel" NOT NULL,
    "externalMessageId" TEXT NOT NULL,
    "rawHash" TEXT NOT NULL,
    "rawPayload" TEXT NOT NULL,
    "sender" TEXT,
    "receivedAt" TIMESTAMP(3) NOT NULL,
    "parserId" TEXT,
    "bankProvider" TEXT,
    "status" "NotifStatus" NOT NULL DEFAULT 'RECEIVED',
    "amount" DECIMAL(14,2),
    "upiRef" TEXT,
    "payerVpa" TEXT,
    "payerName" TEXT,
    "txnTimestamp" TIMESTAMP(3),
    "reportedStatus" "TxnStatus",
    "receivingVpa" TEXT,
    "paymentSourceId" TEXT,
    "transactionId" TEXT,
    "confidence" "Confidence",
    "matchDetail" JSONB,
    "errorCode" TEXT,
    "errorMessage" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "processedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PaymentNotification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Transaction" (
    "id" TEXT NOT NULL,
    "publicId" TEXT NOT NULL,
    "merchantId" TEXT NOT NULL,
    "paymentSourceId" TEXT NOT NULL,
    "merchantQrId" TEXT,
    "qrAllocationId" TEXT,
    "amount" DECIMAL(14,2) NOT NULL,
    "status" "TxnStatus" NOT NULL,
    "upiRef" TEXT,
    "payerName" TEXT,
    "payerVpa" TEXT,
    "paidAt" TIMESTAMP(3) NOT NULL,
    "firstChannel" "Channel" NOT NULL,
    "dedupKey" TEXT NOT NULL,
    "dedupStrength" "Confidence" NOT NULL,
    "attributionMethod" "AttributionMethod" NOT NULL,
    "attributionConfidence" "Confidence" NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Transaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ApiKey" (
    "id" TEXT NOT NULL,
    "merchantId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "keyHash" TEXT NOT NULL,
    "lastFour" TEXT NOT NULL,
    "status" "ActiveStatus" NOT NULL DEFAULT 'ACTIVE',
    "lastUsedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ApiKey_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "actorType" TEXT NOT NULL,
    "actorId" TEXT,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT,
    "merchantId" TEXT,
    "before" JSONB,
    "after" JSONB,
    "ip" TEXT,
    "userAgent" TEXT,
    "requestId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_merchantId_key" ON "User"("merchantId");

-- CreateIndex
CREATE UNIQUE INDEX "Session_tokenHash_key" ON "Session"("tokenHash");

-- CreateIndex
CREATE INDEX "Session_userId_idx" ON "Session"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "Merchant_code_key" ON "Merchant"("code");

-- CreateIndex
CREATE UNIQUE INDEX "BusinessProfile_merchantId_key" ON "BusinessProfile"("merchantId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentSource_vpa_key" ON "PaymentSource"("vpa");

-- CreateIndex
CREATE INDEX "PaymentSource_bankAccountId_idx" ON "PaymentSource"("bankAccountId");

-- CreateIndex
CREATE INDEX "MerchantPaymentSource_paymentSourceId_validFrom_validTo_idx" ON "MerchantPaymentSource"("paymentSourceId", "validFrom", "validTo");

-- CreateIndex
CREATE INDEX "MerchantPaymentSource_merchantId_idx" ON "MerchantPaymentSource"("merchantId");

-- CreateIndex
CREATE UNIQUE INDEX "MerchantQR_name_key" ON "MerchantQR"("name");

-- CreateIndex
CREATE UNIQUE INDEX "MerchantQR_qrIdentifier_key" ON "MerchantQR"("qrIdentifier");

-- CreateIndex
CREATE INDEX "MerchantQR_merchantId_status_idx" ON "MerchantQR"("merchantId", "status");

-- CreateIndex
CREATE INDEX "MerchantQR_paymentSourceId_idx" ON "MerchantQR"("paymentSourceId");

-- CreateIndex
CREATE UNIQUE INDEX "QRConfiguration_merchantQrId_key" ON "QRConfiguration"("merchantQrId");

-- CreateIndex
CREATE INDEX "QRAllocation_merchantQrId_status_idx" ON "QRAllocation"("merchantQrId", "status");

-- CreateIndex
CREATE INDEX "QRAllocation_merchantId_allocatedAt_idx" ON "QRAllocation"("merchantId", "allocatedAt");

-- CreateIndex
CREATE INDEX "PaymentNotification_rawHash_idx" ON "PaymentNotification"("rawHash");

-- CreateIndex
CREATE INDEX "PaymentNotification_upiRef_idx" ON "PaymentNotification"("upiRef");

-- CreateIndex
CREATE INDEX "PaymentNotification_status_receivedAt_idx" ON "PaymentNotification"("status", "receivedAt");

-- CreateIndex
CREATE INDEX "PaymentNotification_transactionId_idx" ON "PaymentNotification"("transactionId");

-- CreateIndex
CREATE UNIQUE INDEX "PaymentNotification_sourceId_externalMessageId_key" ON "PaymentNotification"("sourceId", "externalMessageId");

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_publicId_key" ON "Transaction"("publicId");

-- CreateIndex
CREATE UNIQUE INDEX "Transaction_dedupKey_key" ON "Transaction"("dedupKey");

-- CreateIndex
CREATE INDEX "Transaction_merchantId_paidAt_idx" ON "Transaction"("merchantId", "paidAt");

-- CreateIndex
CREATE INDEX "Transaction_merchantId_status_paidAt_idx" ON "Transaction"("merchantId", "status", "paidAt");

-- CreateIndex
CREATE INDEX "Transaction_paymentSourceId_paidAt_idx" ON "Transaction"("paymentSourceId", "paidAt");

-- CreateIndex
CREATE INDEX "Transaction_upiRef_idx" ON "Transaction"("upiRef");

-- CreateIndex
CREATE UNIQUE INDEX "ApiKey_prefix_key" ON "ApiKey"("prefix");

-- CreateIndex
CREATE INDEX "ApiKey_merchantId_idx" ON "ApiKey"("merchantId");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_idx" ON "AuditLog"("entityType", "entityId");

-- CreateIndex
CREATE INDEX "AuditLog_merchantId_createdAt_idx" ON "AuditLog"("merchantId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- AddForeignKey
ALTER TABLE "User" ADD CONSTRAINT "User_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Session" ADD CONSTRAINT "Session_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BusinessProfile" ADD CONSTRAINT "BusinessProfile_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentSource" ADD CONSTRAINT "PaymentSource_bankAccountId_fkey" FOREIGN KEY ("bankAccountId") REFERENCES "BankAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MerchantPaymentSource" ADD CONSTRAINT "MerchantPaymentSource_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MerchantPaymentSource" ADD CONSTRAINT "MerchantPaymentSource_paymentSourceId_fkey" FOREIGN KEY ("paymentSourceId") REFERENCES "PaymentSource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MerchantQR" ADD CONSTRAINT "MerchantQR_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MerchantQR" ADD CONSTRAINT "MerchantQR_paymentSourceId_fkey" FOREIGN KEY ("paymentSourceId") REFERENCES "PaymentSource"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QRConfiguration" ADD CONSTRAINT "QRConfiguration_merchantQrId_fkey" FOREIGN KEY ("merchantQrId") REFERENCES "MerchantQR"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QRAllocation" ADD CONSTRAINT "QRAllocation_merchantQrId_fkey" FOREIGN KEY ("merchantQrId") REFERENCES "MerchantQR"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "QRAllocation" ADD CONSTRAINT "QRAllocation_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentNotification" ADD CONSTRAINT "PaymentNotification_sourceId_fkey" FOREIGN KEY ("sourceId") REFERENCES "NotificationSource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentNotification" ADD CONSTRAINT "PaymentNotification_parserId_fkey" FOREIGN KEY ("parserId") REFERENCES "NotificationParser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentNotification" ADD CONSTRAINT "PaymentNotification_paymentSourceId_fkey" FOREIGN KEY ("paymentSourceId") REFERENCES "PaymentSource"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PaymentNotification" ADD CONSTRAINT "PaymentNotification_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "Transaction"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_paymentSourceId_fkey" FOREIGN KEY ("paymentSourceId") REFERENCES "PaymentSource"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_merchantQrId_fkey" FOREIGN KEY ("merchantQrId") REFERENCES "MerchantQR"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Transaction" ADD CONSTRAINT "Transaction_qrAllocationId_fkey" FOREIGN KEY ("qrAllocationId") REFERENCES "QRAllocation"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ApiKey" ADD CONSTRAINT "ApiKey_merchantId_fkey" FOREIGN KEY ("merchantId") REFERENCES "Merchant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

const { prisma } = require("./prisma");
const { AppError } = require("../common/errors");

async function resetExpiredQrUsageWindows(client = prisma) {
  await client.$executeRawUnsafe(`
    UPDATE "MerchantQR" AS qr
    SET "usageCount" = 0, "usageWindowStartedAt" = CURRENT_TIMESTAMP
    FROM "QRConfiguration" AS config
    WHERE config."merchantQrId" = qr.id
      AND qr."usageWindowStartedAt" + (config."durationSeconds" * INTERVAL '1 second') <= CURRENT_TIMESTAMP`);
}

async function claimQrUsage(tx, qrId, at = new Date()) {
  const qr = await tx.merchantQR.findUnique({
    where: { id: qrId },
    include: { config: true },
  });
  if (!qr || !qr.config) return false;
  if (
    qr.usageWindowStartedAt.getTime() + qr.config.durationSeconds * 1000 <=
    at.getTime()
  ) {
    await tx.merchantQR.update({
      where: { id: qrId },
      data: { usageCount: 0, usageWindowStartedAt: at },
    });
  }
  const claimed = await tx.merchantQR.updateMany({
    where: {
      id: qrId,
      usageCount: { lt: qr.config.maxTransactions },
    },
    data: { usageCount: { increment: 1 } },
  });
  return claimed.count === 1;
}

async function assertQrAvailable(qr) {
  if (!qr.config) return;
  const windowEnded =
    qr.usageWindowStartedAt.getTime() + qr.config.durationSeconds * 1000 <=
    Date.now();
  if (!windowEnded && qr.usageCount >= qr.config.maxTransactions)
    throw new AppError(
      429,
      "QR_LIMIT_REACHED",
      "QR transaction limit reached; it will reset at the next usage window",
    );
}

module.exports = {
  resetExpiredQrUsageWindows,
  claimQrUsage,
  assertQrAvailable,
};

const { prisma } = require("./prisma");
const { AppError } = require("../common/errors");

// Resets are persisted in the database, so they are independent of browser visits.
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
  if (!qr || qr.status !== "ACTIVE")
    throw new AppError(409, "QR_UNAVAILABLE", "QR is not active");
  if (!qr.config) return;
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
      status: "ACTIVE",
      usageCount: { lt: qr.config.maxTransactions },
    },
    data: { usageCount: { increment: 1 } },
  });
  if (claimed.count !== 1)
    throw new AppError(
      429,
      "QR_LIMIT_REACHED",
      "QR transaction limit reached; it will reset at the next usage window",
    );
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

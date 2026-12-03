const { prisma } = require("../lib/prisma");
const { enqueueNotification } = require("../lib/queue");
const { logger } = require("../lib/logger");

const RECEIVED_AFTER_MS = 5 * 60 * 1000;
const PROCESSING_AFTER_MS = 15 * 60 * 1000;

async function sweepStuckNotifications() {
  const now = Date.now();
  const stuck = await prisma.paymentNotification.findMany({
    where: {
      OR: [
        {
          status: "RECEIVED",
          updatedAt: { lt: new Date(now - RECEIVED_AFTER_MS) },
        },
        {
          status: "PROCESSING",
          updatedAt: { lt: new Date(now - PROCESSING_AFTER_MS) },
        },
      ],
    },
    select: { id: true },
    orderBy: { createdAt: "asc" },
    take: 100,
  });
  if (!stuck.length) return;

  for (const n of stuck) {
    await enqueueNotification(n.id, true);
    await prisma.paymentNotification.update({
      where: { id: n.id },
      data: { updatedAt: new Date() },
    });
  }
  logger.warn({ count: stuck.length }, "re-queued stuck notifications");
}

module.exports = { sweepStuckNotifications };
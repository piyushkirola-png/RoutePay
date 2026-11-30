const { Router } = require("express");
const { prisma } = require("../lib/prisma");
const { AppError } = require("../common/errors");
const { ah } = require("../common/http");
const { audit } = require("../common/audit");
const { resetExpiredQrUsageWindows } = require('../lib/qrUsage');

const adminRoutingRouter = Router();

// Mark any ACTIVE allocation that has run out of time or transactions as terminal.
async function closeUnavailableAllocations(tx, merchantId, at = new Date()) {
  const active = await tx.qRAllocation.findMany({
    where: { merchantId, status: "ACTIVE" },
    include: { merchantQr: { include: { config: true } } },
  });
  for (const allocation of active) {
    const exhausted = allocation.txnCount >= allocation.maxTransactions;
    const expired = allocation.expiresAt <= at;
    if (exhausted || expired) {
      await tx.qRAllocation.update({
        where: { id: allocation.id },
        data: { status: exhausted ? "EXHAUSTED" : "EXPIRED" },
      });
    }
  }
}

async function currentRoute(tx, merchantId, paymentSourceId, at = new Date()) {
  await resetExpiredQrUsageWindows(tx);
  await closeUnavailableAllocations(tx, merchantId, at);

  // 1) Reuse the running ACTIVE allocation if it still has room/time.
  const active = await tx.qRAllocation.findFirst({
    where: {
      merchantId,
      status: "ACTIVE",
      expiresAt: { gt: at },
      ...(paymentSourceId ? { merchantQr: { paymentSourceId } } : {}),
    },
    include: { merchantQr: { include: { config: true, paymentSource: true } } },
    orderBy: { allocatedAt: "asc" },
  });
  if (active && active.txnCount < active.maxTransactions) return active;

  const qrs = await tx.merchantQR.findMany({
    where: {
      merchantId,
      status: "ACTIVE",
      ...(paymentSourceId ? { paymentSourceId } : {}),
    },
    include: { config: true, paymentSource: true },
    orderBy: [{ config: { routingPriority: "asc" } }, { createdAt: "asc" }],
  });

  // Lifetime cap: if usageCount >= maxTransactions, QR is done forever.
  // Duration window: if the QR has an EXHAUSTED/EXPIRED allocation whose
  // allocatedAt is within durationSeconds of `at`, treat it as still cooling.
  const terminal = await tx.qRAllocation.findMany({
    where: { merchantId, status: { in: ["EXHAUSTED", "EXPIRED"] } },
    select: { merchantQrId: true, allocatedAt: true },
  });
  const coolingOff = new Set(
    terminal
      .filter(
        (a) =>
          at.getTime() - a.allocatedAt.getTime() <
          (qrs.find((q) => q.id === a.merchantQrId)?.config?.durationSeconds ??
            0) *
            1000,
      )
      .map((a) => a.merchantQrId),
  );

  const next = qrs.find((q) => {
    if (!q.config) return false;
    if (q.usageCount >= q.config.maxTransactions) return false;
    if (coolingOff.has(q.id)) return false;
    return true;
  });
  if (!next?.config) return null;

  return tx.qRAllocation.create({
    data: {
      merchantId,
      merchantQrId: next.id,
      expiresAt: new Date(at.getTime() + next.config.durationSeconds * 1000),
      maxTransactions: next.config.maxTransactions,
    },
    include: { merchantQr: { include: { config: true, paymentSource: true } } },
  });
}

adminRoutingRouter.get(
  "/merchants/:merchantId/current",
  ah(async (req, res) => {
    const route = await prisma.$transaction((tx) =>
      currentRoute(tx, req.params.merchantId),
    );
    if (!route)
      return res.status(404).json({
        error: {
          code: "NO_ELIGIBLE_QR",
          message: "No eligible QR remains in this routing queue",
        },
      });
    res.json(route);
  }),
);

adminRoutingRouter.post(
  "/merchants/:merchantId/reset",
  ah(async (req, res) => {
    const merchant = await prisma.merchant.findUnique({
      where: { id: req.params.merchantId },
    });
    if (!merchant) throw new AppError(404, "NOT_FOUND", "Merchant not found");
    await prisma.qRAllocation.updateMany({
      where: {
        merchantId: merchant.id,
        status: { in: ["ACTIVE", "EXHAUSTED", "EXPIRED"] },
      },
      data: { status: "RELEASED" },
    });
    const route = await prisma.$transaction((tx) =>
      currentRoute(tx, merchant.id),
    );
    await audit(req, {
      action: "QR_ROUTING_RESET",
      entityType: "Merchant",
      entityId: merchant.id,
      merchantId: merchant.id,
      after: { routeId: route?.id ?? null },
    });
    res.json({ route });
  }),
);

module.exports = {
  adminRoutingRouter,
  currentRoute,
  closeUnavailableAllocations,
};

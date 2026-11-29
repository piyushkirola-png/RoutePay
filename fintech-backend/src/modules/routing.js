const { Router } = require('express');
const { prisma } = require('../lib/prisma');
const { AppError } = require('../common/errors');
const { ah } = require('../common/http');
const { audit } = require('../common/audit');

const adminRoutingRouter = Router();

async function closeUnavailableAllocations(tx, merchantId, at = new Date()) {
  const active = await tx.qRAllocation.findMany({ where: { merchantId, status: 'ACTIVE' }, include: { merchantQr: { include: { config: true } } } });
  for (const allocation of active) {
    const exhausted = allocation.txnCount >= allocation.maxTransactions;
    const expired = allocation.expiresAt <= at;
    if (exhausted || expired) await tx.qRAllocation.update({ where: { id: allocation.id }, data: { status: exhausted ? 'EXHAUSTED' : 'EXPIRED' } });
  }
}

// Returns the current routed QR. A routing window begins when the QR becomes current,
// not when its image was uploaded. Each completed window advances to the next priority.
async function currentRoute(tx, merchantId, paymentSourceId, at = new Date()) {
  await closeUnavailableAllocations(tx, merchantId, at);
  const active = await tx.qRAllocation.findFirst({
    where: { merchantId, status: 'ACTIVE', expiresAt: { gt: at }, ...(paymentSourceId ? { merchantQr: { paymentSourceId } } : {}) },
    include: { merchantQr: { include: { config: true, paymentSource: true } } },
    orderBy: { allocatedAt: 'asc' },
  });
  if (active && active.txnCount < active.maxTransactions) return active;

  const qrs = await tx.merchantQR.findMany({
    where: { merchantId, status: 'ACTIVE', ...(paymentSourceId ? { paymentSourceId } : {}) },
    include: { config: true, paymentSource: true },
    orderBy: [{ config: { routingPriority: 'asc' } }, { createdAt: 'asc' }],
  });
  const used = await tx.qRAllocation.findMany({ where: { merchantId, status: { in: ['EXHAUSTED', 'EXPIRED'] } }, select: { merchantQrId: true } });
  const usedIds = new Set(used.map((x) => x.merchantQrId));
  const next = qrs.find((q) => q.config && !usedIds.has(q.id));
  if (!next?.config) return null;
  return tx.qRAllocation.create({
    data: { merchantId, merchantQrId: next.id, expiresAt: new Date(at.getTime() + next.config.durationSeconds * 1000), maxTransactions: next.config.maxTransactions },
    include: { merchantQr: { include: { config: true, paymentSource: true } } },
  });
}

adminRoutingRouter.get('/merchants/:merchantId/current', ah(async (req, res) => {
  const route = await prisma.$transaction((tx) => currentRoute(tx, req.params.merchantId));
  if (!route) return res.status(404).json({ error: { code: 'NO_ELIGIBLE_QR', message: 'No eligible QR remains in this routing queue' } });
  res.json(route);
}));

adminRoutingRouter.post('/merchants/:merchantId/reset', ah(async (req, res) => {
  const merchant = await prisma.merchant.findUnique({ where: { id: req.params.merchantId } });
  if (!merchant) throw new AppError(404, 'NOT_FOUND', 'Merchant not found');
  await prisma.qRAllocation.updateMany({ where: { merchantId: merchant.id, status: 'ACTIVE' }, data: { status: 'RELEASED' } });
  const route = await prisma.$transaction((tx) => currentRoute(tx, merchant.id));
  await audit(req, { action: 'QR_ROUTING_RESET', entityType: 'Merchant', entityId: merchant.id, merchantId: merchant.id, after: { routeId: route?.id ?? null } });
  res.json({ route });
}));

module.exports = { adminRoutingRouter, currentRoute, closeUnavailableAllocations };

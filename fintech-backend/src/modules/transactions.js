const { Router } = require('express');
const { z } = require('zod');
const { prisma } = require('../lib/prisma');
const { AppError } = require('../common/errors');
const { ah, dateRange, emptyToUndef, merchantIdOf, pageSchema, parse } = require('../common/http');

const filterSchema = pageSchema.extend({
  q: z.string().trim().max(100).optional(),
  status: z.preprocess(emptyToUndef, z.enum(['SUCCESS', 'FAILED']).optional()),
  from: z.preprocess(emptyToUndef, z.string().optional()),
  to: z.preprocess(emptyToUndef, z.string().optional()),
  merchantId: z.preprocess(emptyToUndef, z.string().uuid().optional()),
});

// Merchant-safe projection: no internal matching details.
const merchantSelect = {
  id: true,
  publicId: true,
  amount: true,
  status: true,
  payerName: true,
  payerVpa: true,
  upiRef: true,
  paidAt: true,
  firstChannel: true,
  merchantQr: { select: { name: true } },
};

function buildWhere(f, merchantId) {
  const ci = (field) => ({ [field]: { contains: f.q, mode: 'insensitive' } });
  return {
    merchantId: merchantId ?? f.merchantId,
    status: f.status,
    paidAt: dateRange(f.from, f.to),
    ...(f.q ? { OR: [ci('publicId'), ci('upiRef'), ci('payerVpa'), ci('payerName')] } : {}),
  };
}

const merchantTransactionsRouter = Router();

merchantTransactionsRouter.get(
  '/',
  ah(async (req, res) => {
    const f = parse(filterSchema, req.query);
    const where = buildWhere(f, merchantIdOf(req)); // merchantId always comes from the token
    const [total, items] = await Promise.all([
      prisma.transaction.count({ where }),
      prisma.transaction.findMany({ where, select: merchantSelect, orderBy: { paidAt: 'desc' }, skip: (f.page - 1) * f.pageSize, take: f.pageSize }),
    ]);
    res.json({ total, page: f.page, pageSize: f.pageSize, items });
  }),
);

merchantTransactionsRouter.get(
  '/:id',
  ah(async (req, res) => {
    const t = await prisma.transaction.findFirst({ where: { id: req.params.id, merchantId: merchantIdOf(req) }, select: merchantSelect });
    if (!t) throw new AppError(404, 'NOT_FOUND', 'Transaction not found');
    res.json(t);
  }),
);

const adminTransactionsRouter = Router();

adminTransactionsRouter.get(
  '/',
  ah(async (req, res) => {
    const f = parse(filterSchema, req.query);
    const where = buildWhere(f);
    const [total, items] = await Promise.all([
      prisma.transaction.count({ where }),
      prisma.transaction.findMany({
        where,
        orderBy: { paidAt: 'desc' },
        skip: (f.page - 1) * f.pageSize,
        take: f.pageSize,
        include: { merchant: { select: { id: true, name: true, code: true } }, merchantQr: { select: { name: true } }, paymentSource: { select: { vpa: true } } },
      }),
    ]);
    res.json({ total, page: f.page, pageSize: f.pageSize, items });
  }),
);

adminTransactionsRouter.get(
  '/:id',
  ah(async (req, res) => {
    const t = await prisma.transaction.findUnique({
      where: { id: req.params.id },
      include: {
        merchant: { select: { id: true, name: true, code: true } },
        merchantQr: { select: { name: true } },
        paymentSource: { select: { vpa: true } },
        notifications: {
          orderBy: { receivedAt: 'asc' },
          select: { id: true, channel: true, status: true, receivedAt: true, sender: true, amount: true, upiRef: true, confidence: true, matchDetail: true, parser: { select: { name: true } } },
        },
      },
    });
    if (!t) throw new AppError(404, 'NOT_FOUND', 'Transaction not found');
    res.json(t);
  }),
);

module.exports = { merchantTransactionsRouter, adminTransactionsRouter };
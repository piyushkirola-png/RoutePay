const { Router } = require("express");
const { z } = require("zod");
const { prisma } = require("../lib/prisma");
const { AppError } = require("../common/errors");
const {
  ah,
  dateRange,
  emptyToUndef,
  merchantIdOf,
  pageSchema,
  parse,
} = require("../common/http");
const { pickRateForAmount, computeFees } = require("../lib/rates");

const filterSchema = pageSchema.extend({
  q: z.string().trim().max(100).optional(),
  status: z.preprocess(emptyToUndef, z.enum(["SUCCESS", "FAILED"]).optional()),
  from: z.preprocess(emptyToUndef, z.string().optional()),
  to: z.preprocess(emptyToUndef, z.string().optional()),
  merchantId: z.preprocess(emptyToUndef, z.string().uuid().optional()),
  qrId: z.preprocess(emptyToUndef, z.string().uuid().optional()),
  sourceId: z.preprocess(emptyToUndef, z.string().uuid().optional()),
  minAmount: z.preprocess(
    emptyToUndef,
    z.coerce.number().nonnegative().optional(),
  ),
  maxAmount: z.preprocess(
    emptyToUndef,
    z.coerce.number().nonnegative().optional(),
  ),
});

const merchantSelect = {
  id: true,
  publicId: true,
  amount: true,
  paymentSourceId: true,
  status: true,
  payerName: true,
  payerVpa: true,
  upiRef: true,
  paidAt: true,
  firstChannel: true,
  fees: true,
  appliedRateType: true,
  appliedRateValue: true,
  merchantQr: { select: { id: true, name: true } },
  paymentLink: { select: { amount: true } },
  merchant: {
    select: {
      rates: { orderBy: { minimumAmount: "asc" } },
    },
  },
};

function buildWhere(f, merchantId) {
  const ci = (field) => ({ [field]: { contains: f.q, mode: "insensitive" } });
  return {
    merchantId: merchantId ?? f.merchantId,
    status: f.status,
    paidAt: dateRange(f.from, f.to),
    merchantQrId: f.qrId,
    paymentSourceId: f.sourceId,
    amount:
      f.minAmount !== undefined || f.maxAmount !== undefined
        ? {
            ...(f.minAmount !== undefined ? { gte: f.minAmount } : {}),
            ...(f.maxAmount !== undefined ? { lte: f.maxAmount } : {}),
          }
        : undefined,
    ...(f.q
      ? { OR: [ci("publicId"), ci("upiRef"), ci("payerVpa"), ci("payerName")] }
      : {}),
  };
}

function withAmounts(t) {
  const gross = Number(t.amount);
  let fees;
  if (t.fees !== undefined && t.fees !== null) {
    fees = Number(t.fees);
  } else {
    const slab = pickRateForAmount(t.merchant?.rates, gross);
    fees = slab ? computeFees(slab, gross).total : 0;
  }
  const merchant = t.merchant
    ? { id: t.merchant.id, name: t.merchant.name, code: t.merchant.code }
    : null;
  return {
    ...t,
    merchant,
    requestedAmount: t.paymentLink?.amount ?? t.amount,
    finalAmount: Math.max(0, gross - fees).toFixed(2),
    fees: fees.toFixed(2),
  };
}

const merchantTransactionsRouter = Router();

merchantTransactionsRouter.get(
  "/",
  ah(async (req, res) => {
    const f = parse(filterSchema, req.query);
    const where = buildWhere(f, merchantIdOf(req));
    const [total, items] = await Promise.all([
      prisma.transaction.count({ where }),
      prisma.transaction.findMany({
        where,
        select: merchantSelect,
        orderBy: { paidAt: "desc" },
        skip: (f.page - 1) * f.pageSize,
        take: f.pageSize,
      }),
    ]);
    res.json({
      total,
      page: f.page,
      pageSize: f.pageSize,
      items: items.map(withAmounts),
    });
  }),
);

merchantTransactionsRouter.get(
  "/:id",
  ah(async (req, res) => {
    const t = await prisma.transaction.findFirst({
      where: { id: req.params.id, merchantId: merchantIdOf(req) },
      select: merchantSelect,
    });
    if (!t) throw new AppError(404, "NOT_FOUND", "Transaction not found");
    res.json(withAmounts(t));
  }),
);

const adminTransactionsRouter = Router();

adminTransactionsRouter.get(
  "/",
  ah(async (req, res) => {
    const f = parse(filterSchema, req.query);
    const where = buildWhere(f);
    const [total, items] = await Promise.all([
      prisma.transaction.count({ where }),
      prisma.transaction.findMany({
        where,
        orderBy: { paidAt: "desc" },
        skip: (f.page - 1) * f.pageSize,
        take: f.pageSize,
        include: {
          merchant: {
            select: {
              id: true,
              name: true,
              code: true,
              // was: rate: true,
              rates: { orderBy: { minimumAmount: "asc" } },
            },
          },
          merchantQr: { select: { id: true, name: true } },
          paymentSource: { select: { id: true, vpa: true } },
          paymentLink: { select: { amount: true } },
        },
      }),
    ]);
    res.json({
      total,
      page: f.page,
      pageSize: f.pageSize,
      items: items.map(withAmounts),
    });
  }),
);

adminTransactionsRouter.get(
  "/:id",
  ah(async (req, res) => {
    const t = await prisma.transaction.findUnique({
      where: { id: req.params.id },
      include: {
        merchant: {
          select: {
            id: true,
            name: true,
            code: true,
            // was: rate: true,
            rates: { orderBy: { minimumAmount: "asc" } },
          },
        },
        merchantQr: { select: { name: true } },
        paymentSource: { select: { vpa: true } },
        paymentLink: { select: { amount: true } },
        notifications: {
          orderBy: { receivedAt: "asc" },
          select: {
            id: true,
            channel: true,
            status: true,
            receivedAt: true,
            sender: true,
            amount: true,
            upiRef: true,
            confidence: true,
            matchDetail: true,
            parser: { select: { name: true } },
          },
        },
      },
    });
    if (!t) throw new AppError(404, "NOT_FOUND", "Transaction not found");
    res.json(withAmounts(t));
  }),
);

module.exports = { merchantTransactionsRouter, adminTransactionsRouter };

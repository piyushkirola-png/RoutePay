const { Router } = require("express");
const { z } = require("zod");
const { prisma } = require("../lib/prisma");
const { AppError } = require("../common/errors");
const { ah, pageSchema, parse, merchantIdOf } = require("../common/http");
const { audit } = require("../common/audit");
const { assertNoOverlap } = require("../lib/rates");

const adminMerchantRatesRouter = Router();
const merchantRatesRouter = Router();

const slabBody = z.object({
  rateType: z.enum(["PERCENTAGE", "FIXED"]),
  rateValue: z.coerce.number().positive().max(1_000_000),
  minimumAmount: z.coerce.number().nonnegative().max(1_000_000).default(0),
  maximumAmount: z.preprocess(
    (v) => (v === "" || v === null || v === undefined ? undefined : v),
    z.coerce.number().positive().max(1_000_000).optional(),
  ),
  taxRate: z.coerce.number().min(0).max(100).default(0),
  description: z.string().max(250).optional().nullable(),
});

function normalizeSlab(b) {
  if (b.rateType === "PERCENTAGE" && b.rateValue > 100)
    throw new AppError(400, "VALIDATION_ERROR", "A percentage rate cannot be more than 100");
  if (b.maximumAmount !== undefined && b.maximumAmount < b.minimumAmount)
    throw new AppError(
      400,
      "VALIDATION_ERROR",
      "Maximum amount must be greater than or equal to minimum amount",
    );
  return {
    ...b,
    maximumAmount: b.maximumAmount ?? null,
    description: b.description || null,
  };
}

adminMerchantRatesRouter.get(
  "/",
  ah(async (req, res) => {
    const q = parse(pageSchema.extend({ q: z.string().optional() }), req.query);
    const where = q.q
      ? {
          merchant: {
            OR: [
              { name: { contains: q.q, mode: "insensitive" } },
              { code: { contains: q.q, mode: "insensitive" } },
            ],
          },
        }
      : {};
    const [total, items] = await Promise.all([
      prisma.merchantRate.count({ where }),
      prisma.merchantRate.findMany({
        where,
        orderBy: [{ merchantId: "asc" }, { minimumAmount: "asc" }],
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          merchant: { select: { id: true, name: true, code: true, status: true } },
        },
      }),
    ]);
    res.json({ total, page: q.page, pageSize: q.pageSize, items });
  }),
);

adminMerchantRatesRouter.get(
  "/merchant/:merchantId",
  ah(async (req, res) => {
    const merchant = await prisma.merchant.findUnique({
      where: { id: req.params.merchantId },
      select: { id: true, name: true, code: true, status: true },
    });
    if (!merchant) throw new AppError(404, "NOT_FOUND", "Merchant not found");
    const items = await prisma.merchantRate.findMany({
      where: { merchantId: merchant.id },
      orderBy: { minimumAmount: "asc" },
    });
    res.json({ merchant, items });
  }),
);

adminMerchantRatesRouter.post(
  "/:merchantId",
  ah(async (req, res) => {
    const merchant = await prisma.merchant.findUnique({
      where: { id: req.params.merchantId },
    });
    if (!merchant) throw new AppError(404, "NOT_FOUND", "Merchant not found");

    const b = normalizeSlab(parse(slabBody, req.body));
    const existing = await prisma.merchantRate.findMany({
      where: { merchantId: merchant.id },
    });
    assertNoOverlap(existing, b);

    const rate = await prisma.merchantRate.create({
      data: { merchantId: merchant.id, ...b },
    });
    await audit(req, {
      action: "MERCHANT_RATE_CREATED",
      entityType: "MerchantRate",
      entityId: rate.id,
      merchantId: merchant.id,
      after: rate,
    });
    res.status(201).json(rate);
  }),
);

adminMerchantRatesRouter.put(
  "/rate/:rateId",
  ah(async (req, res) => {
    const before = await prisma.merchantRate.findUnique({
      where: { id: req.params.rateId },
    });
    if (!before) throw new AppError(404, "NOT_FOUND", "Merchant rate not found");

    const b = normalizeSlab(parse(slabBody, req.body));
    const existing = await prisma.merchantRate.findMany({
      where: { merchantId: before.merchantId },
    });
    assertNoOverlap(existing, b, before.id);

    const rate = await prisma.merchantRate.update({
      where: { id: before.id },
      data: { ...b, activeFrom: new Date() },
    });
    await audit(req, {
      action: "MERCHANT_RATE_UPDATED",
      entityType: "MerchantRate",
      entityId: rate.id,
      merchantId: rate.merchantId,
      before,
      after: rate,
    });
    res.json(rate);
  }),
);

adminMerchantRatesRouter.delete(
  "/rate/:rateId",
  ah(async (req, res) => {
    const before = await prisma.merchantRate.findUnique({
      where: { id: req.params.rateId },
    });
    if (!before) throw new AppError(404, "NOT_FOUND", "Merchant rate not found");
    await prisma.merchantRate.delete({ where: { id: before.id } });
    await audit(req, {
      action: "MERCHANT_RATE_DELETED",
      entityType: "MerchantRate",
      entityId: before.id,
      merchantId: before.merchantId,
      before,
    });
    res.status(204).end();
  }),
);

merchantRatesRouter.get(
  "/me",
  ah(async (req, res) => {
    const items = await prisma.merchantRate.findMany({
      where: { merchantId: merchantIdOf(req) },
      orderBy: { minimumAmount: "asc" },
    });
    res.json({ items });
  }),
);

module.exports = { adminMerchantRatesRouter, merchantRatesRouter };
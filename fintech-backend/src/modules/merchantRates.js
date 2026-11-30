const { Router } = require("express");
const { z } = require("zod");
const { prisma } = require("../lib/prisma");
const { AppError } = require("../common/errors");
const { ah, pageSchema, parse, merchantIdOf } = require("../common/http");
const { audit } = require("../common/audit");

const adminMerchantRatesRouter = Router();
const merchantRatesRouter = Router();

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
        orderBy: { createdAt: "desc" },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          merchant: {
            select: { id: true, name: true, code: true, status: true },
          },
        },
      }),
    ]);
    res.json({ total, page: q.page, pageSize: q.pageSize, items });
  }),
);

adminMerchantRatesRouter.put(
  "/:merchantId",
  ah(async (req, res) => {
    const b = parse(
      z.object({
        rateType: z.enum(["PERCENTAGE", "FIXED"]),
        rateValue: z.coerce.number().positive().max(1_000_000),
        minimumAmount: z.coerce.number().nonnegative().max(1_000_000).default(0),
        maximumAmount: z.preprocess((v) => v === '' || v === null ? undefined : v, z.coerce.number().positive().max(1_000_000).optional()),
        taxRate: z.coerce.number().min(0).max(100).default(0),
        description: z.string().max(250).optional().nullable(),
      }),
      req.body,
    );
    if (b.maximumAmount !== undefined && b.maximumAmount < b.minimumAmount)
      throw new AppError(400, "VALIDATION_ERROR", "Maximum amount must be greater than or equal to minimum amount");
    const merchant = await prisma.merchant.findUnique({
      where: { id: req.params.merchantId },
    });
    if (!merchant) throw new AppError(404, "NOT_FOUND", "Merchant not found");
    const before = await prisma.merchantRate.findUnique({
      where: { merchantId: merchant.id },
    });
    const rate = await prisma.merchantRate.upsert({
      where: { merchantId: merchant.id },
      create: {
        merchantId: merchant.id,
        ...b,
        description: b.description || null,
      },
      update: {
        ...b,
        description: b.description || null,
        activeFrom: new Date(),
      },
    });
    await audit(req, {
      action: "MERCHANT_RATE_UPDATED",
      entityType: "MerchantRate",
      entityId: rate.id,
      merchantId: merchant.id,
      before,
      after: rate,
    });
    res.json(rate);
  }),
);

adminMerchantRatesRouter.delete(
  "/:merchantId",
  ah(async (req, res) => {
    const before = await prisma.merchantRate.findUnique({
      where: { merchantId: req.params.merchantId },
    });
    if (!before)
      throw new AppError(404, "NOT_FOUND", "Merchant rate not found");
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
    const rate = await prisma.merchantRate.findUnique({
      where: { merchantId: merchantIdOf(req) },
    });
    res.json({ rate });
  }),
);

module.exports = { adminMerchantRatesRouter, merchantRatesRouter };

const { Router } = require("express");
const { z } = require("zod");
const rateLimit = require("express-rate-limit");
const { Prisma } = require("@prisma/client");
const { prisma } = require("../lib/prisma");
const { AppError } = require("../common/errors");
const { ah, parse } = require("../common/http");
const { audit } = require("../common/audit");
const { apiKeyAuth, apiKeyLimiter } = require("./publicApi");
const { authenticate, requireRole } = require("../common/auth");
const {
  assertQrAvailable,
  resetExpiredQrUsageWindows,
} = require("../lib/qrUsage");
const { assertRateCoverage } = require("../lib/rates");

const publicPayRouter = Router();
const merchantPayRouter = Router();

const payLimiter = rateLimit({
  windowMs: 60_000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  validate: false,
});

const createSchema = z.object({
  orderId: z.string().trim().min(1).max(64),
  amount: z.coerce.number().positive().multipleOf(0.01).max(1_000_000),
  qrIdentifier: z.string().uuid().optional(),
});

const statusQuerySchema = z.object({
  orderId: z.string().trim().min(1).max(64),
});

function buildUpiLink(opts) {
  const enc = (s) => encodeURIComponent(s).replace(/%40/g, "@");
  return (
    `upi://pay?pa=${enc(opts.vpa)}` +
    `&pn=${enc(opts.name)}` +
    `&am=${opts.amount.toFixed(2)}` +
    `&cu=INR` +
    `&tn=${enc(opts.orderId)}`
  );
}

async function createPaymentLink(opts) {
  const qr = await prisma.merchantQR.findUnique({
    where: { qrIdentifier: opts.qrIdentifier },
    include: {
      config: true,
      merchant: { include: { profile: true } },
      paymentSource: { include: { bankAccount: true } },
    },
  });

  if (!qr) throw new AppError(404, "QR_NOT_FOUND", "QR not found");
  if (qr.merchantId !== opts.merchantId)
    throw new AppError(403, "FORBIDDEN", "QR does not belong to this merchant");
  if (qr.status !== "ACTIVE")
    throw new AppError(410, "QR_INACTIVE", "QR is not active");
  if (qr.merchant.status !== "ACTIVE")
    throw new AppError(410, "MERCHANT_INACTIVE", "Merchant is not active");
  if (!qr.paymentSource || qr.paymentSource.status !== "ACTIVE")
    throw new AppError(
      409,
      "NO_PAYMENT_SOURCE",
      "This QR has no active payment source",
    );

  if (qr.config) {
    await resetExpiredQrUsageWindows();
    const currentQr = await prisma.merchantQR.findUnique({
      where: { id: qr.id },
      include: { config: true },
    });
    await assertQrAvailable(currentQr);
  }

  const rates = await prisma.merchantRate.findMany({
    where: { merchantId: opts.merchantId },
    orderBy: { minimumAmount: "asc" },
  });
  assertRateCoverage(rates, opts.amount, qr.merchant.name);

  const link = await prisma.merchantPaymentSource.findFirst({
    where: {
      merchantId: opts.merchantId,
      paymentSourceId: qr.paymentSourceId,
      validFrom: { lte: new Date() },
      OR: [{ validTo: null }, { validTo: { gte: new Date() } }],
    },
  });
  if (!link)
    throw new AppError(
      409,
      "SOURCE_REVOKED",
      "The payment source link is no longer valid",
    );

  const existing = await prisma.paymentLink.findUnique({
    where: {
      merchantId_orderId: {
        merchantId: opts.merchantId,
        orderId: opts.orderId,
      },
    },
  });
  if (existing) {
    if (existing.status === "PENDING" && existing.expiresAt < new Date()) {
      await prisma.paymentLink.update({
        where: { id: existing.id },
        data: { status: "EXPIRED" },
      });
      existing.status = "EXPIRED";
    }
    if (existing.status === "PAID")
      throw new AppError(
        409,
        "ORDER_ALREADY_PAID",
        "This order has already been paid",
      );
    if (existing.status !== "PENDING")
      throw new AppError(
        410,
        "LINK_EXPIRED",
        "This order link has expired or was cancelled. Use a new order ID.",
      );
    if (
      Number(existing.amount).toFixed(2) !== opts.amount.toFixed(2) ||
      existing.merchantQrId !== qr.id
    )
      throw new AppError(
        409,
        "ORDER_CONFLICT",
        "This order ID already exists with a different amount or QR. Use a new order ID.",
      );
    return existing;
  }

  const ps = qr.paymentSource;
  const payeeName =
    ps.displayName ?? qr.merchant.profile?.businessName ?? qr.merchant.name;
  const deepLink = buildUpiLink({
    vpa: ps.vpa,
    name: payeeName,
    amount: opts.amount,
    orderId: opts.orderId,
  });
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000);

  try {
    return await prisma.paymentLink.create({
      data: {
        orderId: opts.orderId,
        merchantId: opts.merchantId,
        merchantQrId: qr.id,
        paymentSourceId: ps.id,
        amount: opts.amount,
        currency: "INR",
        deepLink,
        expectedVpa: ps.vpa,
        accountLast4: ps.bankAccount?.accountLast4 ?? null,
        expiresAt,
      },
    });
  } catch (e) {
    if (
      e instanceof Prisma.PrismaClientKnownRequestError &&
      e.code === "P2002"
    ) {
      const winner = await prisma.paymentLink.findUnique({
        where: {
          merchantId_orderId: {
            merchantId: opts.merchantId,
            orderId: opts.orderId,
          },
        },
      });
      if (winner) return winner;
    }
    throw e;
  }
}

merchantPayRouter.get(
  "/",
  authenticate,
  requireRole("MERCHANT"),
  ah(async (req, res) => {
    const items = await prisma.paymentLink.findMany({
      where: { merchantId: req.auth.merchantId },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: {
        id: true,
        orderId: true,
        amount: true,
        status: true,
        expiresAt: true,
        paidAt: true,
        deepLink: true,
        merchantQr: { select: { name: true } },
      },
    });
    res.json({ items });
  }),
);

merchantPayRouter.post(
  "/",
  authenticate,
  requireRole("MERCHANT"),
  ah(async (req, res) => {
    const { orderId, amount, qrIdentifier } = parse(createSchema, req.body);
    if (!qrIdentifier)
      throw new AppError(400, "VALIDATION_ERROR", "qrIdentifier is required");
    const created = await createPaymentLink({
      qrIdentifier,
      merchantId: req.auth.merchantId,
      orderId,
      amount,
    });
    await audit(req, {
      action: "PAYMENT_LINK_GENERATED",
      entityType: "PaymentLink",
      entityId: created.id,
      merchantId: created.merchantId,
      after: { orderId, amount },
    });
    res.status(201).json({
      orderId: created.orderId,
      deepLink: created.deepLink,
      status: created.status,
      expiresAt: created.expiresAt,
    });
  }),
);

publicPayRouter.post(
  "/:qrIdentifier",
  payLimiter,
  apiKeyAuth,
  apiKeyLimiter,
  ah(async (req, res) => {
    const { orderId, amount } = parse(createSchema, req.body);
    const created = await createPaymentLink({
      qrIdentifier: req.params.qrIdentifier,
      merchantId: req.auth.merchantId,
      orderId,
      amount,
    });
    await audit(null, {
      action: "PAYMENT_LINK_GENERATED",
      entityType: "PaymentLink",
      entityId: created.id,
      merchantId: created.merchantId,
      after: { orderId, amount, channel: "API_KEY" },
    });
    res.status(201).json({
      orderId: created.orderId,
      deepLink: created.deepLink,
      status: created.status,
      expiresAt: created.expiresAt,
    });
  }),
);

publicPayRouter.get(
  "/:qrIdentifier/status",
  payLimiter,
  ah(async (req, res) => {
    const { qrIdentifier } = req.params;
    const { orderId } = parse(statusQuerySchema, req.query);

    const qr = await prisma.merchantQR.findUnique({
      where: { qrIdentifier },
      select: { merchantId: true },
    });
    if (!qr) throw new AppError(404, "QR_NOT_FOUND", "QR not found");

    const link = await prisma.paymentLink.findUnique({
      where: { merchantId_orderId: { merchantId: qr.merchantId, orderId } },
      select: {
        orderId: true,
        status: true,
        amount: true,
        currency: true,
        paidAt: true,
        expiresAt: true,
        transaction: { select: { publicId: true, upiRef: true, paidAt: true } },
      },
    });
    if (!link) throw new AppError(404, "LINK_NOT_FOUND", "No such order");

    if (link.status === "PENDING" && link.expiresAt < new Date()) {
      await prisma.paymentLink
        .update({
          where: { merchantId_orderId: { merchantId: qr.merchantId, orderId } },
          data: { status: "EXPIRED" },
        })
        .catch(() => undefined);
      return res.json({ ...link, status: "EXPIRED" });
    }
    res.json(link);
  }),
);

module.exports = { publicPayRouter, merchantPayRouter, payLimiter };

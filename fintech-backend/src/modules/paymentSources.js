const { Router } = require("express");
const { z } = require("zod");
const { prisma } = require("../lib/prisma");
const { AppError } = require("../common/errors");
const { ah, emptyToUndef, parse } = require("../common/http");
const { audit } = require("../common/audit");

const adminPaymentSourcesRouter = Router();

adminPaymentSourcesRouter.get(
  "/bank-accounts",
  ah(async (_req, res) => {
    res.json(
      await prisma.bankAccount.findMany({
        orderBy: { createdAt: "desc" },
        include: { _count: { select: { sources: true } } },
      }),
    );
  }),
);

adminPaymentSourcesRouter.post(
  "/bank-accounts",
  ah(async (req, res) => {
    const b = parse(
      z.object({
        label: z.string().min(2).max(80),
        bankName: z.string().min(2).max(80),
        accountLast4: z.string().regex(/^\d{4}$/, "Exactly 4 digits"),
      }),
      req.body,
    );
    const row = await prisma.bankAccount.create({ data: b });
    await audit(req, {
      action: "BANK_ACCOUNT_CREATED",
      entityType: "BankAccount",
      entityId: row.id,
      after: row,
    });
    res.status(201).json(row);
  }),
);

adminPaymentSourcesRouter.get(
  "/payment-sources",
  ah(async (_req, res) => {
    res.json(
      await prisma.paymentSource.findMany({
        orderBy: { createdAt: "desc" },
        include: {
          bankAccount: {
            select: { label: true, bankName: true, accountLast4: true },
          },
          merchantLinks: {
            where: { validTo: null },
            include: {
              merchant: { select: { id: true, name: true, code: true } },
            },
          },
        },
      }),
    );
  }),
);

adminPaymentSourcesRouter.post(
  "/payment-sources",
  ah(async (req, res) => {
    const b = parse(
      z.object({
        bankAccountId: z.string().uuid(),
        vpa: z
          .string()
          .trim()
          .toLowerCase()
          .regex(
            /^[a-z0-9._-]{2,}@[a-z0-9]{2,}$/,
            "Enter a valid UPI ID, e.g. shop@bank",
          ),
        displayName: z.preprocess(emptyToUndef, z.string().max(80).optional()),
      }),
      req.body,
    );
    const row = await prisma.paymentSource.create({ data: b });
    await audit(req, {
      action: "PAYMENT_SOURCE_CREATED",
      entityType: "PaymentSource",
      entityId: row.id,
      after: row,
    });
    res.status(201).json(row);
  }),
);

adminPaymentSourcesRouter.post(
  "/payment-sources/:id/merchants",
  ah(async (req, res) => {
    const { merchantId } = parse(
      z.object({ merchantId: z.string().uuid() }),
      req.body,
    );
    const open = await prisma.merchantPaymentSource.findFirst({
      where: { merchantId, paymentSourceId: req.params.id, validTo: null },
    });
    if (open)
      throw new AppError(
        409,
        "ALREADY_LINKED",
        "This merchant is already linked to this payment source",
      );
    const row = await prisma.merchantPaymentSource.create({
      data: { merchantId, paymentSourceId: req.params.id },
    });
    await audit(req, {
      action: "SOURCE_LINKED",
      entityType: "MerchantPaymentSource",
      entityId: row.id,
      merchantId,
      after: row,
    });
    res.status(201).json(row);
  }),
);

adminPaymentSourcesRouter.delete(
  "/merchant-links/:id",
  ah(async (req, res) => {
    // Links are ended, never deleted, so history stays explainable.
    const row = await prisma.merchantPaymentSource.update({
      where: { id: req.params.id },
      data: { validTo: new Date() },
    });
    await audit(req, {
      action: "SOURCE_LINK_ENDED",
      entityType: "MerchantPaymentSource",
      entityId: row.id,
      merchantId: row.merchantId,
    });
    res.json(row);
  }),
);

module.exports = { adminPaymentSourcesRouter };

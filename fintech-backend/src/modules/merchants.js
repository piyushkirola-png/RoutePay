const { Router } = require("express");
const argon2 = require("argon2");
const { z } = require("zod");
const { prisma } = require("../lib/prisma");
const { AppError } = require("../common/errors");
const { ah, emptyToUndef, pageSchema, parse } = require("../common/http");
const { audit } = require("../common/audit");

const adminMerchantsRouter = Router();
const opt = (s) => z.preprocess(emptyToUndef, s.optional());

adminMerchantsRouter.get(
  "/",
  ah(async (req, res) => {
    const q = parse(
      pageSchema.extend({
        q: z.string().optional(),
        status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
      }),
      req.query,
    );
    const where = {
      status: q.status,
      ...(q.q
        ? {
            OR: [
              { name: { contains: q.q, mode: "insensitive" } },
              { code: { contains: q.q, mode: "insensitive" } },
            ],
          }
        : {}),
    };
    const [total, items] = await Promise.all([
      prisma.merchant.count({ where }),
      prisma.merchant.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          user: { select: { email: true } },
          _count: { select: { qrs: true, transactions: true } },
        },
      }),
    ]);
    res.json({ total, page: q.page, pageSize: q.pageSize, items });
  }),
);

adminMerchantsRouter.post(
  "/",
  ah(async (req, res) => {
    const b = parse(
      z.object({
        name: z.string().min(2).max(120),
        code: z
          .string()
          .regex(/^[A-Za-z0-9_-]{2,20}$/)
          .transform((v) => v.toUpperCase()),
        email: z.string().email(),
        password: z.string().min(10).max(128),
        businessEmail: opt(z.string().email()),
        contactNumber: opt(z.string().max(30)),
        address: opt(z.string().max(300)),
      }),
      req.body,
    );
    const passwordHash = await argon2.hash(b.password, {
      type: argon2.argon2id,
    });
    const m = await prisma.merchant.create({
      data: {
        code: b.code,
        name: b.name,
        user: {
          create: {
            email: b.email.toLowerCase(),
            passwordHash,
            role: "MERCHANT",
          },
        },
        profile: {
          create: {
            businessName: b.name,
            businessEmail: b.businessEmail,
            contactNumber: b.contactNumber,
            address: b.address,
          },
        },
      },
      include: { user: { select: { email: true } } },
    });
    await audit(req, {
      action: "MERCHANT_CREATED",
      entityType: "Merchant",
      entityId: m.id,
      merchantId: m.id,
      after: { code: m.code, name: m.name },
    });
    res.status(201).json(m);
  }),
);

adminMerchantsRouter.get(
  "/:id",
  ah(async (req, res) => {
    const m = await prisma.merchant.findUnique({
      where: { id: req.params.id },
      include: {
        user: {
          select: { id: true, email: true, status: true, lastLoginAt: true },
        },
        profile: true,
        sourceLinks: {
          include: { paymentSource: { select: { id: true, vpa: true } } },
          orderBy: { validFrom: "desc" },
        },
        _count: { select: { qrs: true, transactions: true } },
      },
    });
    if (!m) throw new AppError(404, "NOT_FOUND", "Merchant not found");
    res.json(m);
  }),
);

adminMerchantsRouter.patch(
  "/:id",
  ah(async (req, res) => {
    const b = parse(
      z.object({
        name: z.string().min(2).max(120).optional(),
        status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
        businessName: opt(z.string().max(120)),
        businessEmail: opt(z.string().email()),
        contactNumber: opt(z.string().max(30)),
        address: opt(z.string().max(300)),
      }),
      req.body,
    );
    const before = await prisma.merchant.findUnique({
      where: { id: req.params.id },
      include: { profile: true },
    });
    if (!before) throw new AppError(404, "NOT_FOUND", "Merchant not found");
    const m = await prisma.merchant.update({
      where: { id: before.id },
      data: {
        name: b.name,
        status: b.status,
        profile: {
          update: {
            businessName: b.businessName,
            businessEmail: b.businessEmail,
            contactNumber: b.contactNumber,
            address: b.address,
          },
        },
      },
      include: { profile: true },
    });
    if (b.status === "INACTIVE") {
      // Cut off live sessions of a deactivated merchant immediately.
      const u = await prisma.user.findUnique({ where: { merchantId: m.id } });
      if (u)
        await prisma.session.updateMany({
          where: { userId: u.id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
    }
    await audit(req, {
      action: "MERCHANT_UPDATED",
      entityType: "Merchant",
      entityId: m.id,
      merchantId: m.id,
      before,
      after: m,
    });
    res.json(m);
  }),
);

module.exports = { adminMerchantsRouter };

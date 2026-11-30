const { Router } = require("express");
const fs = require("fs");
const path = require("path");
const multer = require("multer");
const { randomUUID } = require("crypto");
const { z } = require("zod");
const { prisma } = require("../lib/prisma");
const { env } = require("../config/env");
const { sha256 } = require("../lib/crypto");
const { AppError } = require("../common/errors");
const {
  ah,
  emptyToUndef,
  pageSchema,
  parse,
  merchantIdOf,
} = require("../common/http");
const { audit } = require("../common/audit");
const { authenticate, requireRole } = require("../common/auth");

const adminQrRouter = Router();

const uploadDir = path.resolve(env.UPLOAD_DIR);
fs.mkdirSync(uploadDir, { recursive: true });
const EXT = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
};

const upload = multer({
  storage: multer.diskStorage({
    destination: uploadDir,
    // Random name, extension derived from the verified mime type, never from the client filename.
    filename: (_r, f, cb) => cb(null, randomUUID() + (EXT[f.mimetype] ?? "")),
  }),
  limits: { fileSize: env.MAX_UPLOAD_MB * 1024 * 1024, files: 1 },
  fileFilter: (_r, f, cb) => cb(null, f.mimetype in EXT),
});

function magicOk(file, mime) {
  const b = Buffer.alloc(12);
  const fd = fs.openSync(file, "r");
  fs.readSync(fd, b, 0, 12, 0);
  fs.closeSync(fd);
  if (mime === "image/png")
    return b.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]));
  if (mime === "image/jpeg")
    return b.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]));
  return (
    b.subarray(0, 4).toString() === "RIFF" &&
    b.subarray(8, 12).toString() === "WEBP"
  );
}

const positiveInt = z.coerce.number().int().min(1);
const uuidOpt = z.preprocess(emptyToUndef, z.string().uuid().optional());

const merchantQrRouter = Router();
merchantQrRouter.use(authenticate, requireRole("MERCHANT"));

merchantQrRouter.get(
  "/",
  ah(async (req, res) => {
    const q = parse(
      pageSchema.extend({
        status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
        q: z.string().optional(),
      }),
      req.query,
    );
    const merchantId = merchantIdOf(req);
    const where = {
      merchantId,
      status: q.status,
      ...(q.q
        ? {
            OR: [
              { name: { contains: q.q, mode: "insensitive" } },
              {
                paymentSource: { vpa: { contains: q.q, mode: "insensitive" } },
              },
            ],
          }
        : {}),
    };
    const [total, items] = await Promise.all([
      prisma.merchantQR.count({ where }),
      prisma.merchantQR.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        select: {
          id: true,
          qrIdentifier: true,
          name: true,
          status: true,
          usageCount: true,
          createdAt: true,
          config: { select: { durationSeconds: true, maxTransactions: true } },
          paymentSource: { select: { id: true, vpa: true, displayName: true } },
        },
      }),
    ]);
    res.json({ total, page: q.page, pageSize: q.pageSize, items });
  }),
);

adminQrRouter.get(
  "/",
  ah(async (req, res) => {
    const q = parse(
      pageSchema.extend({
        merchantId: uuidOpt,
        status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
        q: z.string().optional(),
      }),
      req.query,
    );
    const where = {
      merchantId: q.merchantId,
      status: q.status,
      ...(q.q ? { name: { contains: q.q, mode: "insensitive" } } : {}),
    };
    const [total, items] = await Promise.all([
      prisma.merchantQR.count({ where }),
      prisma.merchantQR.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        include: {
          config: true,
          merchant: { select: { id: true, name: true, code: true } },
          paymentSource: { select: { id: true, vpa: true } },
        },
      }),
    ]);
    res.json({ total, page: q.page, pageSize: q.pageSize, items });
  }),
);

adminQrRouter.post(
  "/",
  upload.single("image"),
  ah(async (req, res) => {
    const file = req.file;
    const cleanup = () =>
      file && fs.existsSync(file.path) && fs.unlinkSync(file.path);
    try {
      if (!file)
        throw new AppError(
          400,
          "INVALID_FILE",
          "Upload a PNG, JPG or WebP image",
        );
      if (!magicOk(file.path, file.mimetype))
        throw new AppError(
          400,
          "INVALID_FILE",
          "File content does not match an image type",
        );
      const b = parse(
        z.object({
          merchantId: z.string().uuid(),
          name: z
            .string()
            .regex(/^[A-Za-z0-9_-]{3,50}$/, "Use 3-50 letters, digits, _ or -"),
          durationSeconds: positiveInt,
          maxTransactions: positiveInt,
          routingPriority: z.coerce.number().int().min(1).max(9999).optional(),
          paymentSourceId: uuidOpt,
        }),
        req.body,
      );

      // Fix 2 — a payment source must be validly linked to this merchant.
      if (b.paymentSourceId) {
        const link = await prisma.merchantPaymentSource.findFirst({
          where: {
            merchantId: b.merchantId,
            paymentSourceId: b.paymentSourceId,
            validFrom: { lte: new Date() },
            OR: [{ validTo: null }, { validTo: { gte: new Date() } }],
          },
        });
        if (!link)
          throw new AppError(
            409,
            "SOURCE_NOT_LINKED",
            "Payment source is not linked to this merchant",
          );
      }

      const qr = await prisma.merchantQR.create({
        data: {
          name: b.name,
          qrIdentifier: randomUUID(),
          merchantId: b.merchantId,
          paymentSourceId: b.paymentSourceId,
          imageKey: file.filename,
          // Fix 1 — hash the raw buffer, not a latin1-mangled string.
          imageSha256: sha256(fs.readFileSync(file.path)),
          mimeType: file.mimetype,
          sizeBytes: file.size,
          config: {
            create: {
              durationSeconds: b.durationSeconds,
              maxTransactions: b.maxTransactions,
              routingPriority: b.routingPriority ?? 100,
            },
          },
        },
        include: { config: true },
      });
      await audit(req, {
        action: "QR_CREATED",
        entityType: "MerchantQR",
        entityId: qr.id,
        merchantId: b.merchantId,
        after: { name: qr.name, config: qr.config },
      });
      res.status(201).json(qr);
    } catch (e) {
      cleanup();
      throw e;
    }
  }),
);

adminQrRouter.patch(
  "/:id",
  ah(async (req, res) => {
    const b = parse(
      z.object({
        name: z
          .string()
          .regex(/^[A-Za-z0-9_-]{3,50}$/)
          .optional(),
        status: z.enum(["ACTIVE", "INACTIVE"]).optional(),
        durationSeconds: positiveInt.optional(),
        maxTransactions: positiveInt.optional(),
        routingPriority: z.coerce.number().int().min(1).max(9999).optional(),
        paymentSourceId: z.string().uuid().nullable().optional(),
      }),
      req.body,
    );
    const before = await prisma.merchantQR.findUnique({
      where: { id: req.params.id },
      include: { config: true },
    });
    if (!before) throw new AppError(404, "NOT_FOUND", "QR not found");

    // Fix 3a — if a new paymentSourceId is being set, verify ownership.
    if (b.paymentSourceId) {
      const link = await prisma.merchantPaymentSource.findFirst({
        where: {
          merchantId: before.merchantId,
          paymentSourceId: b.paymentSourceId,
          validFrom: { lte: new Date() },
          OR: [{ validTo: null }, { validTo: { gte: new Date() } }],
        },
      });
      if (!link)
        throw new AppError(
          409,
          "SOURCE_NOT_LINKED",
          "Payment source is not linked to this merchant",
        );
    }

    // Fix 3b — upsert config so a QR with no config row doesn't crash PATCH.
    const configPatch =
      b.durationSeconds !== undefined || b.maxTransactions !== undefined
        ? {
            upsert: {
              create: {
                durationSeconds: b.durationSeconds ?? 300,
                maxTransactions: b.maxTransactions ?? 10,
                routingPriority: b.routingPriority ?? 100,
              },
              update: {
                durationSeconds: b.durationSeconds,
                maxTransactions: b.maxTransactions,
                routingPriority: b.routingPriority,
              },
            },
          }
        : undefined;

    const qr = await prisma.merchantQR.update({
      where: { id: before.id },
      data: {
        name: b.name,
        status: b.status,
        paymentSourceId: b.paymentSourceId,
        config: configPatch,
      },
      include: { config: true },
    });
    await audit(req, {
      action: "QR_UPDATED",
      entityType: "MerchantQR",
      entityId: qr.id,
      merchantId: qr.merchantId,
      before,
      after: qr,
    });
    res.json(qr);
  }),
);

adminQrRouter.delete(
  "/:id",
  ah(async (req, res) => {
    const qr = await prisma.merchantQR.findUnique({
      where: { id: req.params.id },
      select: { id: true, merchantId: true, imageKey: true },
    });
    if (!qr) throw new AppError(404, "NOT_FOUND", "QR not found");
    await prisma.merchantQR.delete({ where: { id: qr.id } });
    const image = path.join(uploadDir, qr.imageKey);
    if (fs.existsSync(image)) fs.unlinkSync(image);
    await audit(req, {
      action: "QR_DELETED",
      entityType: "MerchantQR",
      entityId: qr.id,
      merchantId: qr.merchantId,
      before: qr,
    });
    res.status(204).end();
  }),
);

adminQrRouter.get(
  "/:id/image",
  ah(async (req, res) => {
    const qr = await prisma.merchantQR.findUnique({
      where: { id: req.params.id },
      select: { imageKey: true, mimeType: true },
    });
    if (!qr) throw new AppError(404, "NOT_FOUND", "QR not found");
    res.setHeader("Content-Type", qr.mimeType);
    res.setHeader("Cache-Control", "private, max-age=300");
    res.sendFile(path.join(uploadDir, qr.imageKey));
  }),
);

module.exports = { adminQrRouter, merchantQrRouter };

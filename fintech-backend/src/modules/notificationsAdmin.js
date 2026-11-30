const { Router } = require("express");
const { z } = require("zod");
const { Prisma } = require("@prisma/client");
const { prisma } = require("../lib/prisma");
const { decrypt } = require("../lib/crypto");
const { enqueueNotification } = require("../lib/queue");
const { AppError } = require("../common/errors");
const {
  ah,
  dateRange,
  emptyToUndef,
  pageSchema,
  parse,
} = require("../common/http");
const { audit } = require("../common/audit");
const { applyRules } = require("../notifications/rules");

const adminNotificationsRouter = Router();
const STATUSES = [
  "RECEIVED",
  "PROCESSING",
  "MATCHED",
  "UNMATCHED",
  "NEEDS_REVIEW",
  "DUPLICATE",
  "IGNORED",
  "PARSE_FAILED",
];

adminNotificationsRouter.get(
  "/",
  ah(async (req, res) => {
    const q = parse(
      pageSchema.extend({
        status: z.preprocess(emptyToUndef, z.enum(STATUSES).optional()),
        channel: z.preprocess(
          emptyToUndef,
          z.enum(["SMS", "EMAIL"]).optional(),
        ),
        from: z.preprocess(emptyToUndef, z.string().optional()),
        to: z.preprocess(emptyToUndef, z.string().optional()),
        q: z.string().trim().max(100).optional(),
        sourceId: z.preprocess(emptyToUndef, z.string().uuid().optional()),
        minAmount: z.preprocess(
          emptyToUndef,
          z.coerce.number().nonnegative().optional(),
        ),
        maxAmount: z.preprocess(
          emptyToUndef,
          z.coerce.number().nonnegative().optional(),
        ),
        upiRef: z.preprocess(
          emptyToUndef,
          z.string().trim().max(100).optional(),
        ),
        vpa: z.preprocess(emptyToUndef, z.string().trim().max(150).optional()),
      }),
      req.query,
    );
    const where = {
      status: q.status,
      channel: q.channel,
      sourceId: q.sourceId,
      receivedAt: dateRange(q.from, q.to),
      amount:
        q.minAmount !== undefined || q.maxAmount !== undefined
          ? {
              ...(q.minAmount !== undefined ? { gte: q.minAmount } : {}),
              ...(q.maxAmount !== undefined ? { lte: q.maxAmount } : {}),
            }
          : undefined,
      ...(q.upiRef
        ? { upiRef: { contains: q.upiRef, mode: "insensitive" } }
        : {}),
      AND: [
        ...(q.q
          ? [
              {
                OR: [
                  { upiRef: { contains: q.q } },
                  { sender: { contains: q.q, mode: "insensitive" } },
                  { payerVpa: { contains: q.q, mode: "insensitive" } },
                ],
              },
            ]
          : []),
        ...(q.vpa
          ? [
              {
                OR: [
                  { payerVpa: { contains: q.vpa, mode: "insensitive" } },
                  { receivingVpa: { contains: q.vpa, mode: "insensitive" } },
                ],
              },
            ]
          : []),
      ],
    };
    const [total, items] = await Promise.all([
      prisma.paymentNotification.count({ where }),
      prisma.paymentNotification.findMany({
        where,
        orderBy: { receivedAt: "desc" },
        skip: (q.page - 1) * q.pageSize,
        take: q.pageSize,
        // rawPayload is intentionally never part of list responses
        select: {
          id: true,
          channel: true,
          status: true,
          sender: true,
          receivedAt: true,
          amount: true,
          upiRef: true,
          payerVpa: true,
          bankProvider: true,
          confidence: true,
          errorCode: true,
          errorMessage: true,
          transactionId: true,
          paymentSource: { select: { vpa: true } },
          parser: { select: { name: true } },
        },
      }),
    ]);
    res.json({ total, page: q.page, pageSize: q.pageSize, items });
  }),
);

adminNotificationsRouter.get(
  "/:id",
  ah(async (req, res) => {
    const n = await prisma.paymentNotification.findUnique({
      where: { id: req.params.id },
      include: {
        parser: { select: { name: true } },
        paymentSource: { select: { vpa: true } },
        source: { select: { name: true } },
      },
    });
    if (!n) throw new AppError(404, "NOT_FOUND", "Notification not found");
    const { rawPayload, ...rest } = n;
    let preview = "";
    try {
      const p = JSON.parse(decrypt(rawPayload));
      preview = `${p.subject ?? ""}\n\n${(p.body ?? "").slice(0, 1500)}`;
    } catch {
      preview = "[unable to decrypt]";
    }
    await audit(req, {
      action: "NOTIFICATION_VIEWED",
      entityType: "PaymentNotification",
      entityId: n.id,
    });
    res.json({ ...rest, rawPreview: preview });
  }),
);

adminNotificationsRouter.post(
  "/:id/reprocess",
  ah(async (req, res) => {
    const n = await prisma.paymentNotification.findUnique({
      where: { id: req.params.id },
      select: { id: true, status: true },
    });
    if (!n) throw new AppError(404, "NOT_FOUND", "Notification not found");
    // Notifications that already produced a transaction (or were ignored) are never re-run.
    if (!["PARSE_FAILED", "UNMATCHED", "NEEDS_REVIEW"].includes(n.status))
      throw new AppError(
        409,
        "NOT_REPROCESSABLE",
        `Cannot reprocess a ${n.status} notification`,
      );
    await prisma.paymentNotification.update({
      where: { id: n.id },
      data: { status: "RECEIVED", errorCode: null, errorMessage: null },
    });
    await enqueueNotification(n.id, true);
    await audit(req, {
      action: "NOTIFICATION_REPROCESS",
      entityType: "PaymentNotification",
      entityId: n.id,
    });
    res.json({ ok: true });
  }),
);

const adminSourcesRouter = Router();
adminSourcesRouter.get(
  "/",
  ah(async (_req, res) => {
    res.json(
      await prisma.notificationSource.findMany({
        orderBy: { createdAt: "asc" },
        include: { _count: { select: { notifications: true } } },
      }),
    );
  }),
);

// ---- Parsers ----
const adminParsersRouter = Router();
const rulesSchema = z.object({
  creditPattern: z.string().min(1),
  failurePattern: z.string().optional(),
  amountPattern: z.string().min(1),
  upiRefPattern: z.string().optional(),
  payerVpaPattern: z.string().optional(),
  payerNamePattern: z.string().optional(),
  receivingVpaPattern: z.string().optional(),
  receivingAccountLast4Pattern: z.string().optional(),
  dateTimePattern: z.string().optional(),
});
const regexOk = (rules) => {
  for (const [k, v] of Object.entries(rules)) {
    if (!v) continue;
    try {
      new RegExp(v, "i");
    } catch {
      throw new AppError(
        400,
        "INVALID_REGEX",
        `${k} is not a valid regular expression`,
      );
    }
  }
};
const parserBody = z.object({
  name: z.string().min(2).max(80),
  bankProvider: z.string().min(2).max(60),
  channel: z.enum(["SMS", "EMAIL"]),
  senderPattern: z.string().min(1),
  subjectPattern: z.preprocess(emptyToUndef, z.string().optional()),
  priority: z.coerce.number().int().min(1).max(10000).default(100),
  isActive: z.boolean().default(true),
  rules: rulesSchema,
});

adminParsersRouter.get(
  "/",
  ah(async (_req, res) => {
    res.json(
      await prisma.notificationParser.findMany({
        orderBy: [{ priority: "asc" }, { createdAt: "asc" }],
      }),
    );
  }),
);

adminParsersRouter.post(
  "/",
  ah(async (req, res) => {
    const b = parse(parserBody, req.body);
    regexOk({
      senderPattern: b.senderPattern,
      subjectPattern: b.subjectPattern,
      ...b.rules,
    });
    const row = await prisma.notificationParser.create({ data: b });
    await audit(req, {
      action: "PARSER_CREATED",
      entityType: "NotificationParser",
      entityId: row.id,
      after: row,
    });
    res.status(201).json(row);
  }),
);

adminParsersRouter.put(
  "/:id",
  ah(async (req, res) => {
    const b = parse(parserBody, req.body);
    regexOk({
      senderPattern: b.senderPattern,
      subjectPattern: b.subjectPattern,
      ...b.rules,
    });
    const before = await prisma.notificationParser.findUnique({
      where: { id: req.params.id },
    });
    if (!before) throw new AppError(404, "NOT_FOUND", "Parser not found");
    const row = await prisma.notificationParser.update({
      where: { id: before.id },
      data: { ...b, version: { increment: 1 } },
    });
    await audit(req, {
      action: "PARSER_UPDATED",
      entityType: "NotificationParser",
      entityId: row.id,
      before,
      after: row,
    });
    res.json(row);
  }),
);

adminParsersRouter.delete(
  "/:id",
  ah(async (req, res) => {
    const before = await prisma.notificationParser.findUnique({
      where: { id: req.params.id },
    });
    if (!before) throw new AppError(404, "NOT_FOUND", "Parser not found");
    await prisma.notificationParser.delete({ where: { id: before.id } });
    await audit(req, {
      action: "PARSER_DELETED",
      entityType: "NotificationParser",
      entityId: before.id,
      before,
    });
    res.status(204).end();
  }),
);

// Try rules against pasted text without saving anything.
adminParsersRouter.post(
  "/test",
  ah(async (req, res) => {
    const b = parse(
      z.object({ rules: rulesSchema, text: z.string().min(1).max(20000) }),
      req.body,
    );
    regexOk(b.rules);
    res.json(applyRules(b.rules, b.text, new Date()));
  }),
);

module.exports = {
  adminNotificationsRouter,
  adminSourcesRouter,
  adminParsersRouter,
};

const { ah, parse } = require("../common/http");
const crypto = require("crypto");
const { env } = require("../config/env");
const express = require("express");
const { z } = require("zod");

const smsIngestRouter = express.Router();

function ingestAuth(req, _res, next) {
  const given = String(req.headers["x-ingest-secret"] ?? "");
  const a = crypto.createHash("sha256").update(given).digest();
  const b = crypto.createHash("sha256").update(env.SMS_INGEST_SECRET).digest();
  if (!crypto.timingSafeEqual(a, b))
    throw new AppError(401, "INVALID_INGEST_SECRET", "Invalid ingest secret");
  next();
}

smsIngestRouter.use(ingestAuth);
smsIngestRouter.use(express.json({ limit: "100kb" }));
smsIngestRouter.use(express.urlencoded({ extended: true, limit: "100kb" }));

const ingestBody = z.object({
  sourceId: z.string().uuid().optional(),
  sender: z.string().max(250).optional(),
  from: z.string().max(250).optional(),
  body: z.string().max(50000).optional(),
  text: z.string().max(50000).optional(),
  receivedAt: z.coerce.date().optional(),
  externalId: z.string().max(200).optional(),
});

function externalIdFor(sender, body, receivedAt) {
  const key = sha256(
    `${sender ?? ""}|${(body ?? "").replace(/\s+/g, " ").trim()}|${receivedAt ? new Date(receivedAt).toISOString() : ""}`,
  );
  return `sms-${key.slice(0, 40)}`;
}

async function resolveSource(sourceId) {
  if (sourceId) {
    const s = await prisma.notificationSource.findUnique({
      where: { id: sourceId },
    });
    if (s && s.channel === "SMS") return s;
    throw new AppError(
      404,
      "SOURCE_NOT_FOUND",
      "Notification source not found",
    );
  }
  const s = await prisma.notificationSource.findFirst({
    where: { channel: "SMS", status: "ACTIVE" },
    orderBy: { createdAt: "asc" },
  });
  if (!s) {
    throw new AppError(
      409,
      "SMS_SOURCE_NOT_CONFIGURED",
      "No SMS notification source is configured",
    );
  }
  return s;
}

smsIngestRouter.post(
  "/sms",
  ah(async (req, res) => {
    const b = parse(ingestBody, req.body);
    const body = (b.body ?? b.text ?? "").trim();
    if (!body) {
      throw new AppError(400, "VALIDATION_ERROR", "Message body is required");
    }
    const sender = b.sender ?? b.from ?? null;
    const source = await resolveSource(b.sourceId);

    const r = await ingestRaw({
      sourceId: source.id,
      channel: "SMS",
      externalMessageId:
        b.externalId ?? externalIdFor(sender, body, b.receivedAt),
      sender,
      subject: "",
      body,
      receivedAt: b.receivedAt ?? new Date(),
    });

    res.json({ status: r, sourceId: source.id, channel: "SMS" });
  }),
);

module.exports = { smsIngestRouter };

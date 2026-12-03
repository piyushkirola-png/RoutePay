const { Router } = require("express");
const { z } = require("zod");
const { prisma } = require("../lib/prisma");
const { env } = require("../config/env");
const { randomToken, sha256 } = require("../lib/crypto");
const { AppError } = require("../common/errors");
const { ah, merchantIdOf, parse } = require("../common/http");
const { audit } = require("../common/audit");

const merchantApiKeysRouter = Router();

merchantApiKeysRouter.use((_req, _res, next) => {
  if (!env.FEATURE_API_KEYS)
    throw new AppError(404, "FEATURE_DISABLED", "API keys are not enabled yet");
  next();
});

const masked = (k) => ({
  id: k.id,
  name: k.name,
  maskedKey: `${k.prefix}••••••••${k.lastFour}`,
  status: k.status,
  createdAt: k.createdAt,
  lastUsedAt: k.lastUsedAt,
});

function newSecret() {
  const secret = `fk_live_${randomToken(32)}`;
  return {
    secret,
    prefix: secret.slice(0, 16),
    keyHash: sha256(secret),
    lastFour: secret.slice(-4),
  };
}

merchantApiKeysRouter.get(
  "/",
  ah(async (req, res) => {
    const rows = await prisma.apiKey.findMany({
      where: { merchantId: merchantIdOf(req) },
      orderBy: { createdAt: "desc" },
    });
    res.json(rows.map(masked));
  }),
);

merchantApiKeysRouter.post(
  "/",
  ah(async (req, res) => {
    const { name } = parse(
      z.object({ name: z.string().min(2).max(60) }),
      req.body,
    );
    const merchantId = merchantIdOf(req);
    const { secret, ...stored } = newSecret();
    const row = await prisma.apiKey.create({
      data: { merchantId, name, ...stored },
    });
    await audit(req, {
      action: "API_KEY_CREATED",
      entityType: "ApiKey",
      entityId: row.id,
      merchantId,
    });
    res.status(201).json({ ...masked(row), secret });
  }),
);

merchantApiKeysRouter.post(
  "/:id/regenerate",
  ah(async (req, res) => {
    const merchantId = merchantIdOf(req);
    const existing = await prisma.apiKey.findFirst({
      where: { id: req.params.id, merchantId },
    });
    if (!existing) throw new AppError(404, "NOT_FOUND", "API key not found");
    const { secret, ...stored } = newSecret();
    const row = await prisma.apiKey.update({
      where: { id: existing.id },
      data: stored,
    });
    await audit(req, {
      action: "API_KEY_REGENERATED",
      entityType: "ApiKey",
      entityId: row.id,
      merchantId,
    });
    res.json({ ...masked(row), secret });
  }),
);

merchantApiKeysRouter.delete(
  "/:id",
  ah(async (req, res) => {
    const merchantId = merchantIdOf(req);
    const existing = await prisma.apiKey.findFirst({
      where: { id: req.params.id, merchantId },
    });
    if (!existing) throw new AppError(404, "NOT_FOUND", "API key not found");
    await prisma.apiKey.delete({ where: { id: existing.id } });
    await audit(req, {
      action: "API_KEY_DELETED",
      entityType: "ApiKey",
      entityId: existing.id,
      merchantId,
    });
    res.json({ ok: true });
  }),
);

merchantApiKeysRouter.patch(
  "/:id/status",
  ah(async (req, res) => {
    const { status } = parse(
      z.object({ status: z.enum(["ACTIVE", "INACTIVE"]) }),
      req.body,
    );
    const merchantId = merchantIdOf(req);
    const existing = await prisma.apiKey.findFirst({
      where: { id: req.params.id, merchantId },
    });
    if (!existing) throw new AppError(404, "NOT_FOUND", "API key not found");
    const row = await prisma.apiKey.update({
      where: { id: existing.id },
      data: { status },
    });
    await audit(req, {
      action: "API_KEY_STATUS",
      entityType: "ApiKey",
      entityId: row.id,
      merchantId,
      after: { status },
    });
    res.json(masked(row));
  }),
);

module.exports = { merchantApiKeysRouter };

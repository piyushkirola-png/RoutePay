const crypto = require("crypto");
const rateLimit = require("express-rate-limit");
const { prisma } = require("../lib/prisma");
const { sha256 } = require("../lib/crypto");
const { AppError } = require("../common/errors");
const { ah } = require("../common/http");

// Merchant API-key authentication for the optional read-only integration API.
const publicLimiter = rateLimit({
  windowMs: 60_000,
  limit: 60,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator: (req) => {
    const h = req.headers.authorization;
    if (h?.startsWith("Bearer ")) return h.slice(7, 23);
    return `ip:${req.ip}`;
  },
  validate: false,
});

const apiKeyAuth = ah(async (req, _res, next) => {
  const h = req.headers.authorization;
  const bad = new AppError(
    401,
    "INVALID_API_KEY",
    "Missing or invalid API key",
  );
  if (!h?.startsWith("Bearer ")) throw bad;
  const token = h.slice(7);
  const key = await prisma.apiKey.findUnique({
    where: { prefix: token.slice(0, 16) },
    include: { merchant: { select: { status: true } } },
  });
  if (!key) throw bad;
  const a = Buffer.from(sha256(token), "hex");
  const b = Buffer.from(key.keyHash, "hex");
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) throw bad;
  if (
    key.status !== "ACTIVE" ||
    key.merchant.status !== "ACTIVE" ||
    (key.expiresAt && key.expiresAt < new Date())
  )
    throw bad;
  req.auth = {
    userId: `apikey:${key.id}`,
    role: "MERCHANT",
    merchantId: key.merchantId,
  };
  prisma.apiKey
    .update({ where: { id: key.id }, data: { lastUsedAt: new Date() } })
    .catch(() => undefined);
  next();
});

module.exports = { publicLimiter, apiKeyAuth };

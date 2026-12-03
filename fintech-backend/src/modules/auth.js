const { Router } = require("express");
const argon2 = require("argon2");
const jwt = require("jsonwebtoken");
const rateLimit = require("express-rate-limit");
const { z } = require("zod");
const { prisma } = require("../lib/prisma");
const { env } = require("../config/env");
const { randomToken, sha256 } = require("../lib/crypto");
const { AppError } = require("../common/errors");
const { ah, parse } = require("../common/http");
const { authenticate } = require("../common/auth");
const { audit } = require("../common/audit");

const authRouter = Router();
const COOKIE = "rt";
const DUMMY_HASH = argon2.hash("not-a-real-password", {
  type: argon2.argon2id,
});
const REUSE_GRACE_MS = 15_000;
const cookieOpts = {
  httpOnly: true,
  secure: env.COOKIE_SECURE,
  sameSite: "lax",
  path: "/api/v1/auth",
};

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: true,
  legacyHeaders: false,
});

function publicUser(u) {
  return { id: u.id, email: u.email, role: u.role, merchantId: u.merchantId };
}

async function issue(res, user) {
  const accessToken = jwt.sign(
    { role: user.role, merchantId: user.merchantId },
    env.JWT_ACCESS_SECRET,
    {
      subject: user.id,
      expiresIn: env.ACCESS_TOKEN_TTL,
      algorithm: "HS256",
    },
  );
  const raw = randomToken(48);
  await prisma.session.create({
    data: {
      userId: user.id,
      tokenHash: sha256(raw),
      expiresAt: new Date(Date.now() + env.REFRESH_TOKEN_DAYS * 864e5),
    },
  });
  res.cookie(COOKIE, raw, {
    ...cookieOpts,
    maxAge: env.REFRESH_TOKEN_DAYS * 864e5,
  });
  return { accessToken, user: publicUser(user) };
}

async function assertUsable(user) {
  if (user.status !== "ACTIVE")
    throw new AppError(403, "ACCOUNT_DISABLED", "This account is disabled");
  if (user.role === "MERCHANT") {
    const m = await prisma.merchant.findUnique({
      where: { id: user.merchantId ?? "" },
      select: { status: true },
    });
    if (!m || m.status !== "ACTIVE")
      throw new AppError(
        403,
        "ACCOUNT_DISABLED",
        "This merchant account is disabled",
      );
  }
}

authRouter.post(
  "/login",
  loginLimiter,
  ah(async (req, res) => {
    const { email, password } = parse(
      z.object({ email: z.string().email(), password: z.string().min(1) }),
      req.body,
    );
    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase() },
    });
    const hash = user ? user.passwordHash : await DUMMY_HASH;
    const valid = await argon2.verify(hash, password);
    const ok = Boolean(user) && valid;
    if (!user || !ok)
      throw new AppError(
        401,
        "INVALID_CREDENTIALS",
        "Incorrect email or password",
      );
    await assertUsable(user);
    await prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });
    res.json(await issue(res, user));
  }),
);

authRouter.post(
  "/refresh",
  ah(async (req, res) => {
    const raw = req.cookies?.[COOKIE];
    if (!raw) throw new AppError(401, "NO_SESSION", "Not signed in");
    const s = await prisma.session.findUnique({
      where: { tokenHash: sha256(raw) },
      include: { user: true },
    });
    if (!s) throw new AppError(401, "NO_SESSION", "Not signed in");
    if (s.expiresAt < new Date())
      throw new AppError(401, "SESSION_EXPIRED", "Please sign in again");
    if (s.revokedAt) {
      const recentlyRotated =
        s.rotatedAt && Date.now() - s.rotatedAt.getTime() < REUSE_GRACE_MS;
      if (!recentlyRotated) {
        await prisma.session.updateMany({
          where: { userId: s.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        res.clearCookie(COOKIE, cookieOpts);
        throw new AppError(401, "SESSION_REVOKED", "Please sign in again");
      }
    } else {
      const now = new Date();
      await prisma.session.updateMany({
        where: { id: s.id, revokedAt: null },
        data: { revokedAt: now, rotatedAt: now },
      });
    }
    await assertUsable(s.user);
    res.json(await issue(res, s.user));
  }),
);

authRouter.post(
  "/logout",
  ah(async (req, res) => {
    const raw = req.cookies?.[COOKIE];
    if (raw)
      await prisma.session.updateMany({
        where: { tokenHash: sha256(raw), revokedAt: null },
        data: { revokedAt: new Date() },
      });
    res.clearCookie(COOKIE, cookieOpts);
    res.json({ ok: true });
  }),
);

authRouter.get(
  "/me",
  authenticate,
  ah(async (req, res) => {
    const u = await prisma.user.findUnique({
      where: { id: req.auth.userId },
      select: {
        id: true,
        email: true,
        role: true,
        merchantId: true,
        lastLoginAt: true,
        merchant: { select: { name: true, code: true } },
      },
    });
    if (!u) throw new AppError(401, "UNAUTHENTICATED", "Please sign in");
    res.json(u);
  }),
);

authRouter.post(
  "/change-password",
  authenticate,
  ah(async (req, res) => {
    const { currentPassword, newPassword } = parse(
      z.object({
        currentPassword: z.string().min(1),
        newPassword: z.string().min(10).max(128),
      }),
      req.body,
    );
    const u = await prisma.user.findUniqueOrThrow({
      where: { id: req.auth.userId },
    });
    if (!(await argon2.verify(u.passwordHash, currentPassword)))
      throw new AppError(
        400,
        "WRONG_PASSWORD",
        "Current password is incorrect",
      );
    await prisma.user.update({
      where: { id: u.id },
      data: {
        passwordHash: await argon2.hash(newPassword, { type: argon2.argon2id }),
      },
    });
    await prisma.session.updateMany({
      where: { userId: u.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    await audit(req, {
      action: "PASSWORD_CHANGED",
      entityType: "User",
      entityId: u.id,
      merchantId: u.merchantId,
    });
    res.clearCookie(COOKIE, cookieOpts);
    res.json({ ok: true });
  }),
);

module.exports = { authRouter };

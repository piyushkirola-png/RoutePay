const jwt = require("jsonwebtoken");
const { env } = require("../config/env");
const { AppError } = require("./errors");

function authenticate(req, _res, next) {
  const h = req.headers.authorization;
  if (!h?.startsWith("Bearer "))
    throw new AppError(401, "UNAUTHENTICATED", "Please sign in");
  try {
    const p = jwt.verify(h.slice(7), env.JWT_ACCESS_SECRET, {
      algorithms: ["HS256"],
    });
    req.auth = {
      userId: p.sub,
      role: p.role,
      merchantId: p.merchantId ?? null,
    };
    next();
  } catch {
    throw new AppError(
      401,
      "TOKEN_INVALID",
      "Session expired, please sign in again",
    );
  }
}

const requireRole = (role) => (req, _res, next) => {
  if (req.auth?.role !== role) {
    throw new AppError(
      403,
      "FORBIDDEN",
      "You do not have access to this resource",
    );
  }
  next();
};

module.exports = { authenticate, requireRole };

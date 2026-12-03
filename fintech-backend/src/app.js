const express = require("express");
const helmet = require("helmet");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const rateLimit = require("express-rate-limit");
const multer = require("multer");
const { Prisma } = require("@prisma/client");
const { env } = require("./config/env");
const { logger, requestLogger } = require("./lib/logger");
const { AppError } = require("./common/errors");
const { authenticate, requireRole } = require("./common/auth");
const { authRouter } = require("./modules/auth");
const { adminMerchantsRouter } = require("./modules/merchants");
const { adminPaymentSourcesRouter } = require("./modules/paymentSources");
const {
  publicPayRouter,
  merchantPayRouter,
} = require("./modules/paymentLinks");
const { adminQrRouter, merchantQrRouter } = require("./modules/qr");
const {
  adminTransactionsRouter,
  merchantTransactionsRouter,
} = require("./modules/transactions");
const {
  adminDashboardRouter,
  adminReportsRouter,
  merchantDashboardRouter,
  merchantReportsRouter,
} = require("./modules/stats");
const {
  adminNotificationsRouter,
  adminParsersRouter,
  adminSourcesRouter,
} = require("./modules/notificationsAdmin");
const { merchantApiKeysRouter } = require("./modules/apiKeys");
const { merchantProfileRouter } = require("./modules/profile");
const { adminAuditRouter } = require("./modules/audit");
const {
  adminMerchantRatesRouter,
  merchantRatesRouter,
} = require("./modules/merchantRates");
const { adminRoutingRouter } = require("./modules/routing");
const {
  apiKeyAuth,
  apiKeyLimiter,
  publicLimiter,
} = require("./modules/publicApi");
const { smsIngestRouter } = require("./modules/smsIngest");

function createApp() {
  const app = express();
  app.set("trust proxy", 1);
  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN.split(","), credentials: true }));
  app.use(express.json({ limit: "100kb" }));
  app.use(cookieParser());
  app.use(requestLogger);
  app.use(
    rateLimit({
      windowMs: 60_000,
      limit: 300,
      standardHeaders: true,
      legacyHeaders: false,
    }),
  );

  app.get("/health", (_req, res) => res.json({ ok: true }));

  const v1 = express.Router();
  v1.use("/auth", authRouter);

  const merchant = express.Router();
  merchant.use(authenticate, requireRole("MERCHANT"));
  merchant.use("/dashboard", merchantDashboardRouter);
  merchant.use("/transactions", merchantTransactionsRouter);
  merchant.use("/reports", merchantReportsRouter);
  merchant.use("/business-profile", merchantProfileRouter);
  merchant.use("/api-keys", merchantApiKeysRouter);
  merchant.use("/qrs", merchantQrRouter);
  merchant.use("/payment-links", merchantPayRouter);
  merchant.use("/rate", merchantRatesRouter);
  v1.use("/merchant", merchant);
  if (env.FEATURE_API_KEYS)
    v1.use(
      "/public/transactions",
      publicLimiter,
      apiKeyAuth,
      apiKeyLimiter,
      merchantTransactionsRouter,
    );

  v1.use("/public/pay", publicPayRouter);
  v1.use("/public/notify", publicLimiter, smsIngestRouter);

  const admin = express.Router();
  admin.use(authenticate, requireRole("ADMIN"));
  admin.use("/dashboard", adminDashboardRouter);
  admin.use("/merchants", adminMerchantsRouter);
  admin.use("/qrs", adminQrRouter);
  admin.use("/transactions", adminTransactionsRouter);
  admin.use("/reports", adminReportsRouter);
  admin.use("/notifications", adminNotificationsRouter);
  admin.use("/notification-sources", adminSourcesRouter);
  admin.use("/parsers", adminParsersRouter);
  admin.use("/audit-logs", adminAuditRouter);
  admin.use("/merchant-rates", adminMerchantRatesRouter);
  admin.use("/routing", adminRoutingRouter);
  admin.use("/", adminPaymentSourcesRouter);
  v1.use("/admin", admin);

  app.use("/api/v1", v1);
  app.use((_req, res) =>
    res
      .status(404)
      .json({ error: { code: "NOT_FOUND", message: "Route not found" } }),
  );

  app.use((err, req, res, _next) => {
    if (err instanceof AppError)
      return res.status(err.status).json({
        error: { code: err.code, message: err.message, details: err.details },
      });
    if (err instanceof Prisma.PrismaClientKnownRequestError) {
      if (err.code === "P2002")
        return res.status(409).json({
          error: {
            code: "DUPLICATE_VALUE",
            message: "A record with this value already exists",
            details: err.meta?.target,
          },
        });
      if (err.code === "P2025")
        return res
          .status(404)
          .json({ error: { code: "NOT_FOUND", message: "Record not found" } });
      if (err.code === "P2003")
        return res
          .status(409)
          .json({
            error: {
              code: "RECORD_IN_USE",
              message:
                "This record is used by existing payment data and cannot be deleted",
            },
          });
    }
    if (err instanceof multer.MulterError) {
      const msg =
        err.code === "LIMIT_FILE_SIZE"
          ? `Image must be under ${env.MAX_UPLOAD_MB} MB`
          : "Invalid upload";
      return res
        .status(400)
        .json({ error: { code: "INVALID_FILE", message: msg } });
    }
    if (err.type === "entity.parse.failed")
      return res.status(400).json({
        error: { code: "INVALID_JSON", message: "Request body is not valid JSON" },
      });
    if (err.type === "entity.too.large")
      return res.status(413).json({
        error: { code: "PAYLOAD_TOO_LARGE", message: "Request body is too large" },
      });
    logger.error(err, "Unexpected server error");
    return res
      .status(500)
      .json({ error: { code: "INTERNAL", message: "Something went wrong" } });
  });

  return app;
}

module.exports = { createApp };

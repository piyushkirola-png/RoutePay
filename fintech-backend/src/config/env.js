require("dotenv/config");
const { z } = require("zod");

const bool = z
  .enum(["true", "false"])
  .default("false")
  .transform((v) => v === "true");

const schema = z.object({
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1),
  REDIS_URL: z.string().min(1),
  JWT_ACCESS_SECRET: z
    .string()
    .min(32, "JWT_ACCESS_SECRET must be at least 32 chars"),
  ACCESS_TOKEN_TTL: z.string().default("15m"),
  REFRESH_TOKEN_DAYS: z.coerce.number().default(7),
  COOKIE_SECURE: bool,
  CORS_ORIGIN: z.string().default("http://localhost:5173"),
  UPLOAD_DIR: z.string().default("./uploads"),
  MAX_UPLOAD_MB: z.coerce.number().default(2),
  NOTIF_ENCRYPTION_KEY: z
    .string()
    .regex(/^[0-9a-fA-F]{64}$/, "NOTIF_ENCRYPTION_KEY must be 64 hex chars"),
  IMAP_HOST: z.string().optional(),
  IMAP_PORT: z.coerce.number().default(993),
  IMAP_SECURE: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  IMAP_USER: z.string().optional(),
  IMAP_PASS: z.string().optional(),
  SMS_IMAP_HOST: z.string().optional(),
  SMS_IMAP_PORT: z.coerce.number().default(993),
  SMS_IMAP_SECURE: z
    .enum(["true", "false"])
    .default("true")
    .transform((v) => v === "true"),
  SMS_IMAP_USER: z.string().optional(),
  SMS_IMAP_PASS: z.string().optional(),
  EMAIL_POLL_SECONDS: z.coerce.number().default(30),
  EMAIL_BACKFILL_DAYS: z.coerce.number().default(2),
  ALLOCATION_GRACE_SECONDS: z.coerce.number().default(600),
  FEATURE_API_KEYS: bool,
  SMS_INGEST_SECRET: z
    .string()
    .min(24, "SMS_INGEST_SECRET must be at least 24 chars"),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error(
    "Invalid environment configuration:",
    parsed.error.flatten().fieldErrors,
  );
  process.exit(1);
}

const env = parsed.data;
if (env.NODE_ENV === "production" && !env.COOKIE_SECURE)
  console.warn(
    "WARNING: COOKIE_SECURE is false in production. Set COOKIE_SECURE=true when serving over HTTPS.",
  );
const imapConfigured = Boolean(env.IMAP_HOST && env.IMAP_USER && env.IMAP_PASS);

module.exports = { env, imapConfigured };

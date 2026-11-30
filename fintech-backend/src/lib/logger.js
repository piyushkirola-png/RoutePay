function details(value) {
  if (!value || typeof value !== "object") return "";
  return Object.entries(value)
    .filter(([, v]) => v !== undefined && v !== null && v !== "")
    .map(
      ([key, item]) =>
        `${key}=${item instanceof Error ? item.message : String(item)}`,
    )
    .join(" · ");
}

function write(icon, message, meta) {
  const suffix = details(meta);
  console.log(`${icon} ${message}${suffix ? ` — ${suffix}` : ""}`);
}

function parseArgs(metaOrMessage, maybeMessage) {
  return typeof metaOrMessage === "string"
    ? { message: metaOrMessage, meta: undefined }
    : { message: maybeMessage ?? "Operation completed", meta: metaOrMessage };
}

const logger = {
  info(metaOrMessage, maybeMessage) {
    const { message, meta } = parseArgs(metaOrMessage, maybeMessage);
    write("✅", message, meta);
  },
  warn(metaOrMessage, maybeMessage) {
    const { message, meta } = parseArgs(metaOrMessage, maybeMessage);
    write("⚠️", message, meta);
  },
  error(metaOrMessage, maybeMessage) {
    const { message, meta } = parseArgs(metaOrMessage, maybeMessage);
    const error = metaOrMessage instanceof Error ? metaOrMessage : meta?.err;
    write(
      "❌",
      error ? `${message}: ${error.message}` : message,
      meta && { ...meta, err: undefined },
    );
  },
  debug() {},
};

function requestLogger(req, res, next) {
  const startedAt = Date.now();
  res.on("finish", () => {
    const status = res.statusCode;
    const icon = status >= 500 ? "❌" : status >= 400 ? "⚠️" : "📥";
    if (req.originalUrl !== "/health")
      console.log(
        `${icon} ${req.method} ${req.originalUrl} → ${status} (${Date.now() - startedAt}ms)`,
      );
  });
  req.log = logger;
  next();
}

module.exports = { logger, requestLogger };

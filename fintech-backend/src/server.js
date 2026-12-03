const { createApp } = require("./app");
const { env } = require("./config/env");
const { logger } = require("./lib/logger");

const server = createApp().listen(env.PORT, () =>
  logger.info(`Server listening on port ${env.PORT}`),
);

const shutdown = () => {
  logger.info("Server shutting down");
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(1), 10_000).unref();
};
process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);

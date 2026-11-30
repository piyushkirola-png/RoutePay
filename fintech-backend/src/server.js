const { createApp } = require("./app");
const { env } = require("./config/env");
const { logger } = require("./lib/logger");

createApp().listen(env.PORT, () =>
  logger.info(`Server listening on : ${env.PORT}`),
);

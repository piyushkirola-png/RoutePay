const { createApp } = require('./app');
const { env } = require('./config/env');
const { logger } = require('./lib/logger');

createApp().listen(env.PORT, () => logger.info(`API listening on :${env.PORT}`));
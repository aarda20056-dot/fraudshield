import { createApp } from './app.js';
import { config } from './config.js';
import { logger } from './logger.js';

const { app } = createApp();

const server = app.listen(config.port, config.host, () => {
  logger.info({ port: config.port, smtp: `${config.smtp.host}:${config.smtp.port}` }, 'notification dinliyor');
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    logger.info({ signal }, 'kapanıyor');
    server.close(() => process.exit(0));
  });
}

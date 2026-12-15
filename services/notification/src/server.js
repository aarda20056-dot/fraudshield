import { createApp } from './app.js';
import { config } from './config.js';
import { connectDatabase } from './db.js';
import { createDelivery } from './delivery.js';
import { logger } from './logger.js';
import { createTransport } from './mailer.js';
import { createNotifier } from './notifier.js';
import { createRepository } from './repository.js';

// Veritabanına bağlanamazsa servis açılmaz: compose yeniden başlatır (restart: unless-stopped).
const { client, db } = await connectDatabase(config.mongoUri);
const repository = createRepository(db);
const delivery = createDelivery({ repository, transport: createTransport(), logger, config });
const notifier = createNotifier({ repository, delivery, logger, config });
const { app } = createApp({ notifier, repository, logger });

const server = app.listen(config.port, config.host, () => {
  logger.info({ port: config.port, smtp: `${config.smtp.host}:${config.smtp.port}` }, 'notification dinliyor');
});
// Mailpit kapalıyken kalan e-postalar 30 sn'lik turla yeniden denenir (sözleşme §4).
delivery.start();

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    logger.info({ signal }, 'kapanıyor');
    delivery.stop();
    server.close(() => client.close().finally(() => process.exit(0)));
  });
}

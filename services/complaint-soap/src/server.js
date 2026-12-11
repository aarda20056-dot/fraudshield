import { createApp } from './app.js';
import { config } from './config.js';
import { connectDatabase } from './db.js';
import { logger } from './logger.js';
import { createComplaintRepository } from './repository.js';
import { startStatusScheduler } from './scheduler.js';

let database;
try {
  database = await connectDatabase(config.mongoUri);
} catch (err) {
  // Veritabanı yoksa servis açılmaz; compose yeniden başlatır (restart: unless-stopped).
  logger.fatal({ err: err.message }, 'MongoDB bağlantısı kurulamadı');
  process.exit(1);
}

const repository = createComplaintRepository(database.collection);
const { app } = createApp({
  repository,
  checkDatabase: () => database.client.db().command({ ping: 1 }),
});
const stopScheduler = startStatusScheduler({ repository, stepSeconds: config.statusStepSeconds, logger });

const server = app.listen(config.port, config.host, () => {
  logger.info(
    { port: config.port, wsdl: `http://localhost:${config.port}${config.soapPath}?wsdl` },
    'complaint-soap dinliyor',
  );
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    logger.info({ signal }, 'kapanıyor');
    stopScheduler();
    server.close(async () => {
      await database.client.close();
      process.exit(0);
    });
  });
}

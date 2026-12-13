// Process entry point: reads the config, builds the app and listens.
import pino from 'pino';
import { MongoClient } from 'mongodb';
import { createApp } from './app.js';
import { loadConfig } from './config.js';

function main() {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    process.stderr.write(`${err.message}\n`);
    process.exit(1);
  }
  const logger = pino({ level: config.logLevel });

  const mongo = config.mongoUri ? new MongoClient(config.mongoUri, { serverSelectionTimeoutMS: 1500, timeoutMS: 2000 }) : null;
  const app = createApp({ config, logger, db: mongo?.db() });
  const server = app.listen(config.port, (err) => {
    if (err) {
      logger.fatal({ err }, 'link-check could not start');
      process.exit(1);
      return;
    }
    logger.info({ port: config.port, safeBrowsingMode: config.safeBrowsingMode }, 'link-check listening');
  });

  const shutdown = (signal) => {
    logger.info({ signal }, 'shutting down');
    server.close(async () => { await mongo?.close(); process.exit(0); });
    setTimeout(() => process.exit(0), 5_000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main();

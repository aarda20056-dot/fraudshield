// Process entry point: reads the config, builds the app and listens.
import pino from 'pino';
import { MongoClient } from 'mongodb';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { keepConnecting } from './mongo.js';

function main() {
  let config;
  try {
    config = loadConfig();
  } catch (err) {
    process.stderr.write(`${err.message}\n`);
    process.exit(1);
  }
  const logger = pino({ level: config.logLevel });

  // Every wait on MongoDB is bounded: `timeoutMS` has no effect in this driver version.
  const mongo = config.mongoUri
    ? new MongoClient(config.mongoUri, {
      appName: 'link-check', serverSelectionTimeoutMS: 1_500, connectTimeoutMS: 1_500,
      waitQueueTimeoutMS: 1_500, socketTimeoutMS: 2_000,
    })
    : null;
  let closing = false;
  if (mongo) void keepConnecting(mongo, logger, { stopped: () => closing });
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
    closing = true;
    logger.info({ signal }, 'shutting down');
    server.close(async () => { await mongo?.close(); process.exit(0); });
    setTimeout(() => process.exit(0), 5_000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main();

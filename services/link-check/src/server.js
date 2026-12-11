// Process entry point: reads the config, builds the app and listens.
import pino from 'pino';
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

  if (config.safeBrowsingMode === 'live') {
    // The Google Safe Browsing call arrives with K2-07; until then only the
    // fixed list exists, and answering "clean" in live mode would be a lie.
    logger.fatal('SAFE_BROWSING_MODE=live is not available before K2-07; use mock');
    process.exit(1);
  }

  const app = createApp({ config, logger });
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
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5_000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

main();

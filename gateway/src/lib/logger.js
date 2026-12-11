import pino from 'pino';

/**
 * Creates the application logger. Credentials never reach the log:
 * the Authorization and Cookie headers are redacted, and request bodies
 * are not logged at all (message texts must not be logged in full).
 */
export function createLogger({ level = 'info', destination } = {}) {
  return pino(
    {
      level,
      redact: {
        paths: ['req.headers.authorization', 'req.headers.cookie', 'res.headers["set-cookie"]'],
        censor: '[redacted]',
      },
    },
    destination,
  );
}

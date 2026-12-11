import { randomUUID } from 'node:crypto';
import express from 'express';
import { pinoHttp } from 'pino-http';
import { z } from 'zod';
import { hostOf, mockVerdict } from './mockVerdicts.js';

export const REQUEST_ID_HEADER = 'X-Request-Id';
export const MAX_URLS = 50;
export const MAX_URL_LENGTH = 2048;

// The gateway forwards its own request id so that both logs can be matched
// (docs/decisions.md §13). Anything that does not look like an id is replaced.
const REQUEST_ID_PATTERN = /^[A-Za-z0-9-]{8,64}$/;

const linkCheckBody = z.strictObject({
  urls: z.array(z.string().min(1).max(MAX_URL_LENGTH)).min(1).max(MAX_URLS),
});

class HttpError extends Error {
  constructor(status, code, message, details = null) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

function requestId() {
  return (req, res, next) => {
    const incoming = req.get(REQUEST_ID_HEADER);
    req.id = incoming && REQUEST_ID_PATTERN.test(incoming) ? incoming : randomUUID();
    res.setHeader(REQUEST_ID_HEADER, req.id);
    next();
  };
}

function httpLogger(logger) {
  return pinoHttp({
    logger,
    genReqId: (req) => req.id ?? randomUUID(),
    quietReqLogger: true,
    customAttributeKeys: { reqId: 'requestId' },
    customLogLevel: (req, res, err) => {
      if (err || res.statusCode >= 500) return 'error';
      if (res.statusCode >= 400) return 'warn';
      return 'info';
    },
    serializers: {
      req: (req) => ({ method: req.method, url: req.url?.split('?')[0] }),
      res: (res) => ({ statusCode: res.statusCode }),
    },
  });
}

/**
 * Builds the Express application without listening.
 *
 * @param {object} options
 * @param {object} options.config  frozen config from loadConfig()
 * @param {object} options.logger  pino logger
 */
export function createApp({ config, logger }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(requestId());
  app.use(httpLogger(logger));
  app.use(express.json({ limit: '128kb' }));

  app.get('/health', (req, res) => {
    res.json({ status: 'ok', safeBrowsingMode: config.safeBrowsingMode });
  });

  app.post('/internal/link-check', (req, res) => {
    const parsed = linkCheckBody.safeParse(req.body);
    if (!parsed.success) {
      throw new HttpError(400, 'VALIDATION_ERROR', 'İstek doğrulanamadı.', {
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }
    const started = performance.now();
    const results = parsed.data.urls.map(mockVerdict);
    for (const result of results) {
      // The host is enough to follow a decision; full URLs can carry personal data.
      req.log.info(
        { host: hostOf(result.url), verdict: result.verdict, source: result.source, mode: config.safeBrowsingMode },
        'link checked',
      );
    }
    req.log.debug({ count: results.length, durationMs: performance.now() - started }, 'link-check done');
    res.json({ results });
  });

  app.use((req, res, next) => {
    next(new HttpError(404, 'NOT_FOUND', 'İstenen adres bulunamadı.'));
  });

  // Express recognises an error handler by its four parameters.
  app.use((err, req, res, next) => {
    let error = err;
    if (!(err instanceof HttpError)) {
      // body-parser errors (malformed JSON, body too large, bad charset) carry a 4xx status.
      error =
        typeof err.type === 'string' && err.status >= 400 && err.status < 500
          ? new HttpError(400, 'VALIDATION_ERROR', 'İstek gövdesi okunamadı.')
          : new HttpError(500, 'INTERNAL_ERROR', 'Beklenmeyen bir hata oluştu.');
      if (error.status === 500) req.log?.error({ err }, 'unexpected error');
    }
    res.status(error.status).json({
      code: error.code,
      message: error.message,
      details: error.details,
      requestId: req.id,
    });
  });

  return app;
}

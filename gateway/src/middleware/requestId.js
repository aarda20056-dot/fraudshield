import { randomUUID } from 'node:crypto';
import { pinoHttp } from 'pino-http';

export const REQUEST_ID_HEADER = 'X-Request-Id';

/**
 * Gives every request a fresh UUID: `req.id` and the X-Request-Id response
 * header. It must be the first middleware so that error and 404 responses
 * carry the header too. A client-supplied X-Request-Id is ignored on purpose:
 * the value ends up in logs and in error bodies.
 */
export function requestId() {
  return (req, res, next) => {
    req.id = randomUUID();
    res.setHeader(REQUEST_ID_HEADER, req.id);
    next();
  };
}

// Path segments that are credentials: the single-use family invite token
// (POST /api/v1/family-invites/{token}/accept). A refused attempt leaves the
// token valid, so it must not reach the log.
const SECRET_PATH_SEGMENTS = [/(\/family-invites\/)[^/]+/];

/** The path to log: no query string, secret segments masked. */
export function loggablePath(url) {
  return SECRET_PATH_SEGMENTS.reduce((path, pattern) => path.replace(pattern, '$1***'), url?.split('?')[0]);
}

/**
 * HTTP logger bound to the request id: `req.log` and the access-log line
 * both carry `requestId`. Mount it right after requestId().
 */
export function httpLogger(logger) {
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
      // Method, path and status are enough; query strings, headers and secret
      // path segments stay out of the log.
      req: (req) => ({ method: req.method, url: loggablePath(req.url) }),
      res: (res) => ({ statusCode: res.statusCode }),
    },
  });
}

import { ZodError } from 'zod';
import { AppError, notFound, validationError } from '../lib/errors.js';
import { zodIssuesToDetails } from '../lib/validation.js';

export { AppError };

export const NOT_FOUND_MESSAGE = 'İstenen adres bulunamadı.';

/** Terminal middleware for paths no route matched: 404 NOT_FOUND. */
export function notFoundHandler() {
  return (req, res, next) => {
    next(notFound(NOT_FOUND_MESSAGE));
  };
}

// Request errors raised by express.json() (body-parser) before any route
// runs, keyed by their `type`. They are the caller's fault: 400.
const BODY_ERROR_MESSAGES = Object.freeze({
  'entity.parse.failed': 'Gövde geçerli bir JSON değil',
  'entity.too.large': 'Gövde izin verilen boyutu aşıyor',
  'request.size.invalid': 'Gövde boyutu Content-Length ile uyuşmuyor',
  'request.aborted': 'İstek tamamlanmadan kesildi',
  'encoding.unsupported': 'Gövde kodlaması desteklenmiyor',
  'charset.unsupported': 'Gövde karakter kümesi desteklenmiyor',
});

// Translates anything thrown in the app to an AppError. Unknown errors become
// a generic 500 so that stack traces, queries or internal addresses never
// reach the client.
//
// A `status` on a foreign error is NOT trusted: an HTTP client error from a
// downstream service may carry the upstream status (404, 429 ...), and that
// is a gateway failure to log, not the caller's mistake. Only the framework's
// own request errors are mapped to 400; modules raise AppError for the rest.
function toAppError(err) {
  if (err instanceof AppError) return err;
  if (err instanceof ZodError) return validationError(zodIssuesToDetails(err.issues));

  if (typeof err?.type === 'string' && Object.hasOwn(BODY_ERROR_MESSAGES, err.type)) {
    return validationError([{ path: '', message: BODY_ERROR_MESSAGES[err.type] }]);
  }
  // The router could not percent-decode a path parameter (`/messages/%E0%A4%A`).
  if (err instanceof URIError && err.status === 400) {
    return validationError([{ path: '', message: 'Adres çözümlenemedi' }]);
  }

  return new AppError(500, 'INTERNAL_ERROR', 'Beklenmeyen bir hata oluştu. Lütfen daha sonra tekrar deneyin.');
}

/**
 * Central error handler; must be registered last. Every error response has
 * exactly the body { code, message, details, requestId }.
 */
export function errorHandler({ logger } = {}) {
  // Express recognises error handlers by their four parameters.
  return (err, req, res, next) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const appError = toAppError(err);
    if (appError.status >= 500) {
      // The original error goes to the log only, next to the request id.
      (req.log ?? logger)?.error({ err, requestId: req.id }, 'request failed');
    }
    if (appError.status === 401) res.setHeader('WWW-Authenticate', 'Bearer');
    res.status(appError.status).json({
      code: appError.code,
      message: appError.message,
      details: appError.details ?? null,
      requestId: req.id,
    });
  };
}

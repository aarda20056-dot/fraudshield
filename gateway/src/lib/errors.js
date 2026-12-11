// Application errors. Every error response has the body
// { code, message, details, requestId } (docs/api-conventions.md, section 5).
// `message` is shown to end users, so it is Turkish and never carries internals.

export class AppError extends Error {
  /**
   * @param {number} status   HTTP status code
   * @param {string} code     machine-readable code from the error table (UPPER_SNAKE_CASE)
   * @param {string} message  user-facing Turkish sentence
   * @param {object|null} [details]
   */
  constructor(status, code, message, details = null) {
    super(message);
    this.name = 'AppError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const validationError = (issues, message = 'İstek doğrulanamadı.') =>
  new AppError(400, 'VALIDATION_ERROR', message, { issues });

export const unauthorized = () =>
  new AppError(401, 'UNAUTHORIZED', 'Bu işlem için giriş yapmalısınız.');

export const tokenExpired = () => new AppError(401, 'TOKEN_EXPIRED', 'Oturum süresi doldu.');

export const forbidden = (permission) =>
  new AppError(403, 'FORBIDDEN', 'Bu işlem için yetkiniz yok.', { permission });

// The request itself is fine; something the gateway depends on (MongoDB) is
// not reachable right now.
export const serviceUnavailable = () =>
  new AppError(503, 'SERVICE_UNAVAILABLE', 'Servis şu an kullanılamıyor. Lütfen biraz sonra tekrar deneyin.');

export const notFound = (message = 'Kayıt bulunamadı.') => new AppError(404, 'NOT_FOUND', message);

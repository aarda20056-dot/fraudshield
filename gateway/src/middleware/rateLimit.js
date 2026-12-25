// Optional rate limit (K2-10): 429 RATE_LIMITED on POST /auth/login and
// POST /messages/analyze only (docs/api-conventions.md §5, gateway.yaml
// TooManyRequests).
//
// A fixed window per key, kept in this process's memory: the gateway runs as
// a single container, so no shared store is needed. A restart forgets the
// counts, which only ever lets requests through. Expired windows are swept
// once per window, so the map holds at most the keys seen in one window.
import { AppError } from '../lib/errors.js';

export const RATE_LIMITED_MESSAGE = 'Çok fazla deneme yaptınız. Lütfen biraz bekleyin.';

export const rateLimited = (retryAfterSeconds) =>
  new AppError(429, 'RATE_LIMITED', RATE_LIMITED_MESSAGE, { retryAfterSeconds });

/**
 * @param {object} options
 * @param {number} options.max          requests allowed per window and key; 0 turns the limit off
 * @param {number} options.windowMs     window length in milliseconds
 * @param {(req) => string} options.key the counted unit (client and account, or user)
 * @param {() => number} [options.now]  clock, for tests
 */
export function createRateLimit({ max, windowMs, key, now = Date.now }) {
  if (!max) return (req, res, next) => next();

  const windows = new Map(); // key -> { count, resetAt }
  let nextSweep = 0;

  return (req, res, next) => {
    const at = now();
    if (at >= nextSweep) {
      for (const [id, window] of windows) if (window.resetAt <= at) windows.delete(id);
      nextSweep = at + windowMs;
    }

    const id = key(req);
    let window = windows.get(id);
    if (!window || window.resetAt <= at) {
      window = { count: 0, resetAt: at + windowMs };
      windows.set(id, window);
    }
    window.count += 1;
    if (window.count <= max) {
      next();
      return;
    }

    const retryAfterSeconds = Math.max(1, Math.ceil((window.resetAt - at) / 1000));
    res.set('Retry-After', String(retryAfterSeconds));
    next(rateLimited(retryAfterSeconds));
  };
}

export const LOGIN_WINDOW_MS = 15 * 60_000;
export const ANALYZE_WINDOW_MS = 60_000;

// Login attempts are counted per client address and e-mail together: guessing
// one account's password is slowed down, while other people behind the same
// address (a school or office network) can still sign in.
export const loginKey = (req) => `${req.ip}|${req.validated.body.email.toLowerCase()}`;

// Analyses are counted per signed-in user.
export const analyzeKey = (req) => req.user.id;

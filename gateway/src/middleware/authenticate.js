import jwt from 'jsonwebtoken';
import { tokenExpired, unauthorized } from '../lib/errors.js';
import { OBJECT_ID_PATTERN } from '../lib/schemas.js';
import { JWT_ALGORITHM } from '../lib/tokens.js';

const BEARER = /^Bearer ([A-Za-z0-9\-._~+/]+=*)$/;

/**
 * Verifies the `Authorization: Bearer <jwt>` access token and sets
 * `req.user = { id, role }` (`sub` and `role` claims).
 *   - no header, malformed header, bad signature, wrong algorithm, no `exp`
 *     claim, `sub` that is not a user id or missing `role` -> 401 UNAUTHORIZED
 *   - expired token                                        -> 401 TOKEN_EXPIRED
 * The algorithm list is explicit, so `alg: none` and other algorithms are
 * rejected. An access token must expire: one without `exp` would be valid
 * forever, so it is refused even when the signature is right.
 */
export function createAuthenticate({ jwtSecret }) {
  if (!jwtSecret) throw new Error('createAuthenticate needs a jwtSecret');

  return function authenticate(req, res, next) {
    const match = BEARER.exec(req.get('authorization') ?? '');
    if (!match) throw unauthorized();

    let payload;
    try {
      payload = jwt.verify(match[1], jwtSecret, { algorithms: [JWT_ALGORITHM] });
    } catch (err) {
      if (err instanceof jwt.TokenExpiredError) throw tokenExpired();
      throw unauthorized();
    }

    const { sub, role, exp } = payload ?? {};
    if (
      typeof exp !== 'number' ||
      typeof sub !== 'string' ||
      !OBJECT_ID_PATTERN.test(sub) ||
      typeof role !== 'string' ||
      role === ''
    ) {
      throw unauthorized();
    }
    req.user = { id: sub, role };
    next();
  };
}

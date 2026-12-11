import jwt from 'jsonwebtoken';

export const JWT_ALGORITHM = 'HS256';
export const ACCESS_TOKEN_TTL_SECONDS = 15 * 60;

/**
 * Signs an access token: HS256, `sub` = user id, `role` = application role.
 * `expiresIn` is in seconds (or a jsonwebtoken time span such as "15m").
 */
export function signAccessToken({ sub, role }, secret, { expiresIn = ACCESS_TOKEN_TTL_SECONDS } = {}) {
  return jwt.sign({ role }, secret, { algorithm: JWT_ALGORITHM, subject: sub, expiresIn });
}

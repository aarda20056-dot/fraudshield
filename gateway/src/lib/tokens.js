import { createHash, randomBytes } from 'node:crypto';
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

/** SHA-256 of a string as 64 lowercase hex characters (docs/nosql/data-model.md §10). */
export const sha256Hex = (value) => createHash('sha256').update(value, 'utf8').digest('hex');

/**
 * An opaque refresh token: 32 random bytes as 64 hex characters. Only its
 * SHA-256 is stored (sessions.refreshTokenHash); the token itself travels in
 * request and response bodies only.
 */
export const createRefreshToken = () => randomBytes(32).toString('hex');

/**
 * devices.deviceKey: the client's deviceId when it sends one, otherwise
 * "ua-sha256:" + the SHA-256 of the User-Agent (64 hex, not shortened).
 */
export const deviceKeyFor = ({ deviceId, userAgent }) =>
  deviceId ?? `ua-sha256:${sha256Hex(userAgent ?? '')}`;

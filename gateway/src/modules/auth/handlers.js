// Handlers of the auth module (K2-05): registration, login, refresh rotation,
// logout, profile and devices, on the store from src/data.
//
//   - Passwords: bcrypt (bcryptjs, cost 10); the hash never leaves the store.
//   - Access token: JWT HS256, 15 minutes, claims sub and role.
//   - Refresh token: 64 random hex characters, 7 days (REFRESH_TOKEN_TTL_DAYS);
//     only its SHA-256 is stored in sessions, and every refresh replaces it.
//   - Every successful login upserts the device and records the session's device.
//   - Successful and failed logins are written to audit_logs.
import { randomBytes } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { DuplicateEmailError } from '../../data/errors.js';
import { writeAuditLog } from '../../lib/audit.js';
import { AppError, unauthorized } from '../../lib/errors.js';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  createRefreshToken,
  deviceKeyFor,
  sha256Hex,
  signAccessToken,
} from '../../lib/tokens.js';

export const BCRYPT_ROUNDS = 10;
const DAY_MS = 24 * 60 * 60 * 1000;

const DEFAULT_PREFERENCES = Object.freeze({
  notifications: { email: true, inApp: true },
  shareMessageText: false,
});

// Compared against when the e-mail is unknown, so that a wrong e-mail and a
// wrong password take the same time and give the same answer.
const DUMMY_HASH = bcrypt.hashSync(randomBytes(16).toString('hex'), BCRYPT_ROUNDS);

const invalidCredentials = () =>
  new AppError(401, 'INVALID_CREDENTIALS', 'E-posta ya da parola hatalı.');
const invalidRefreshToken = () =>
  new AppError(401, 'INVALID_REFRESH_TOKEN', 'Oturumun süresi doldu. Lütfen yeniden giriş yapın.');
const emailAlreadyRegistered = () =>
  new AppError(409, 'EMAIL_ALREADY_REGISTERED', 'Bu e-posta adresiyle kayıtlı bir hesap var.');

/** E-mail addresses are compared and stored in lower case. */
const normalizeEmail = (email) => email.trim().toLowerCase();

/** The User schema of the contract: no password hash, no internal fields. */
export const toUserResponse = ({ id, email, fullName, role, preferences, createdAt, lastLoginAt }) => ({
  id, email, fullName, role, preferences, createdAt, lastLoginAt: lastLoginAt ?? null,
});

const toDeviceResponse = ({ id, userAgent, lastSeenAt, createdAt }) => ({
  id, userAgent: userAgent ?? null, lastSeenAt, createdAt,
});

/** Handlers keyed by operationId. */
export function createHandlers({ store, config, parsePagination, now = () => new Date() }) {
  const refreshTtlMs = config.refreshTokenTtlDays * DAY_MS;

  async function issueTokens(user, deviceId, at) {
    const refreshToken = createRefreshToken();
    await store.sessions.create({
      userId: user.id,
      deviceId,
      refreshTokenHash: sha256Hex(refreshToken),
      expiresAt: new Date(at.getTime() + refreshTtlMs),
      createdAt: at,
    });
    return {
      accessToken: signAccessToken({ sub: user.id, role: user.role }, config.jwtSecret),
      refreshToken,
      tokenType: 'Bearer',
      expiresIn: ACCESS_TOKEN_TTL_SECONDS,
    };
  }

  async function currentUser(req) {
    const user = await store.users.findById(req.user.id);
    // A valid token of a user that no longer exists.
    if (!user) throw unauthorized();
    return user;
  }

  return {
    async registerUser(req, res) {
      const { email, password, fullName } = req.validated.body;
      const at = now();
      try {
        const user = await store.users.insert({
          email: normalizeEmail(email),
          passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS),
          fullName: fullName.trim(),
          role: 'user',
          preferences: structuredClone(DEFAULT_PREFERENCES),
          createdAt: at,
        });
        res.status(201).json(toUserResponse(user));
      } catch (err) {
        if (err instanceof DuplicateEmailError) throw emailAlreadyRegistered();
        throw err;
      }
    },

    async loginUser(req, res) {
      const { email, password, deviceId } = req.validated.body;
      const user = await store.users.findByEmail(normalizeEmail(email));
      const passwordOk = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
      const audit = { store, log: req.log };

      if (!user || !passwordOk) {
        await writeAuditLog(audit, {
          action: 'auth.login.failure',
          actorId: user?.id ?? null,
          actorRole: user?.role ?? null,
          resource: { type: 'user', id: user?.id ?? null },
          details: { reason: user ? 'wrong_password' : 'unknown_email' },
          req,
        });
        throw invalidCredentials();
      }

      const at = now();
      const userAgent = req.get('user-agent') || undefined;
      const device = await store.devices.upsert({
        userId: user.id,
        deviceKey: deviceKeyFor({ deviceId, userAgent }),
        userAgent,
        at,
      });
      const loggedIn = await store.users.markLogin(user.id, at);
      const tokens = await issueTokens(loggedIn, device.id, at);
      await writeAuditLog(audit, {
        action: 'auth.login.success',
        actorId: user.id,
        actorRole: user.role,
        resource: { type: 'user', id: user.id },
        details: { deviceId: device.id },
        req,
        at,
      });
      res.status(200).json({ ...tokens, user: toUserResponse(loggedIn) });
    },

    async refreshTokens(req, res) {
      const at = now();
      const session = await store.sessions.consume(sha256Hex(req.validated.body.refreshToken), at);
      if (!session) throw invalidRefreshToken();
      const user = await store.users.findById(session.userId);
      if (!user) throw invalidRefreshToken();
      res.status(200).json(await issueTokens(user, session.deviceId, at));
    },

    async logoutUser(req, res) {
      // Unknown tokens get the same answer: logging out is repeatable.
      await store.sessions.remove(sha256Hex(req.validated.body.refreshToken));
      res.status(204).end();
    },

    async getCurrentUser(req, res) {
      res.status(200).json(toUserResponse(await currentUser(req)));
    },

    async updateCurrentUser(req, res) {
      const user = await store.users.updateFullName(req.user.id, req.validated.body.fullName.trim(), now());
      if (!user) throw unauthorized();
      res.status(200).json(toUserResponse(user));
    },

    async listMyDevices(req, res) {
      const { page, limit } = parsePagination(req.query);
      const { items, total } = await store.devices.listByUser(req.user.id, { page, limit });
      res.status(200).json({ items: items.map(toDeviceResponse), page, limit, total });
    },
  };
}

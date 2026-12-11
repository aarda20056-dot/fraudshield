import { forbidden, serviceUnavailable, unauthorized } from '../lib/errors.js';
import { withTimeout } from '../lib/timeout.js';

export const DEFAULT_ROLE_CACHE_TTL_MS = 30_000;
export const DEFAULT_ROLE_LOOKUP_TIMEOUT_MS = 3_000;

/**
 * Builds the `requirePermission(permission)` middleware factory.
 *
 * The permission list of `req.user.role` comes from the roles repository
 * (`getPermissions(roleName) -> string[] | null`) and is kept in memory for
 * `ttlMs`, so a change in the roles collection is picked up within that time
 * without a database read per request. A role without the permission and an
 * unknown role both get 403 FORBIDDEN. When the roles cannot be read (MongoDB
 * unreachable, or no answer within `lookupTimeoutMs`) the answer is 503
 * SERVICE_UNAVAILABLE, never a pass and never a request left open; the
 * failure is logged with the request id and is not cached.
 */
export function createRequirePermission({
  rolesRepository,
  ttlMs = DEFAULT_ROLE_CACHE_TTL_MS,
  lookupTimeoutMs = DEFAULT_ROLE_LOOKUP_TIMEOUT_MS,
  now = Date.now,
}) {
  if (typeof rolesRepository?.getPermissions !== 'function') {
    throw new Error('createRequirePermission needs a rolesRepository with getPermissions()');
  }
  const cache = new Map(); // role name -> { expiresAt, permissions: Promise<Set<string>|null> }

  function permissionsOf(role) {
    const hit = cache.get(role);
    if (hit && hit.expiresAt > now()) return hit.permissions;

    // Every request for the role awaits this one promise, so it must settle:
    // a repository that never answers is cut off by the timeout.
    const permissions = withTimeout(
      Promise.resolve().then(() => rolesRepository.getPermissions(role)),
      lookupTimeoutMs,
      'role lookup',
    ).then((list) => (list ? new Set(list) : null));
    const entry = { expiresAt: now() + ttlMs, permissions };
    cache.set(role, entry);
    permissions.catch(() => {
      if (cache.get(role) === entry) cache.delete(role);
    });
    return permissions;
  }

  return function requirePermission(permission) {
    if (typeof permission !== 'string' || !/^[a-z]+:[a-z]+(-[a-z]+)*$/.test(permission)) {
      throw new Error(`Invalid permission name: ${permission}`);
    }
    return async function checkPermission(req, res, next) {
      // Reaching this point without authenticate is a wiring mistake; fail closed.
      if (!req.user?.role) throw unauthorized();
      let permissions;
      try {
        permissions = await permissionsOf(req.user.role);
      } catch (err) {
        req.log?.error({ err, requestId: req.id }, 'role permissions could not be read');
        throw serviceUnavailable();
      }
      if (!permissions?.has(permission)) throw forbidden(permission);
      next();
    };
  };
}

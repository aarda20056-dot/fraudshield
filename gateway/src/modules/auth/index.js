// auth module: registration, login, token refresh, logout, profile, devices.
// Reference implementation of the module pattern (docs/api-conventions.md):
// routes here, handlers in handlers.js, request schemas in schemas.js and
// one mock per operationId under mocks/.
import { Router } from 'express';
import { createHandlers } from './handlers.js';
import { loginBody, refreshTokenBody, registerBody, updateProfileBody } from './schemas.js';

export function createRouter(deps) {
  const { authenticate, requirePermission, validate } = deps;
  const handlers = createHandlers(deps);
  const router = Router();

  // Public operations (x-role: public): no authenticate, no permission.
  router.post('/auth/register', validate({ body: registerBody }), handlers.registerUser);
  router.post('/auth/login', validate({ body: loginBody }), handlers.loginUser);
  router.post('/auth/refresh', validate({ body: refreshTokenBody }), handlers.refreshTokens);
  router.post('/auth/logout', validate({ body: refreshTokenBody }), handlers.logoutUser);

  // Protected operations: authenticate, then the operation's x-permission.
  router.get(
    '/users/me',
    authenticate,
    requirePermission('auth:read-profile'),
    handlers.getCurrentUser,
  );
  router.patch(
    '/users/me',
    authenticate,
    requirePermission('auth:update-profile'),
    validate({ body: updateProfileBody }),
    handlers.updateCurrentUser,
  );
  router.get(
    '/users/me/devices',
    authenticate,
    requirePermission('auth:list-devices'),
    handlers.listMyDevices,
  );

  return router;
}

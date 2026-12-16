// notifications module: in-app notification list, read marks and the
// notification/sharing preferences of the signed-in user.
// Follows the module pattern (docs/api-conventions.md): routes here, handlers
// in handlers.js, request schemas in schemas.js.
import { Router } from 'express';
import { createHandlers } from './handlers.js';
import { notificationIdParams, notificationPreferencesBody } from './schemas.js';

/** The handlers answer from the store and the notification service, so the contract test does not compare bodies with the examples. */
export const servesMocks = false;

export function createRouter(deps) {
  const { authenticate, requirePermission, validate } = deps;
  const handlers = createHandlers(deps);
  const router = Router();

  // Every operation is x-role: user: authenticate, then the operation's x-permission.
  router.get(
    '/notifications',
    authenticate,
    requirePermission('notifications:list'),
    handlers.listNotifications,
  );
  // Registered before /notifications/:id/read; the two paths cannot collide
  // (different method and shape), the order only keeps the literal path first.
  router.post(
    '/notifications/read-all',
    authenticate,
    requirePermission('notifications:mark-read'),
    handlers.markAllNotificationsRead,
  );
  router.patch(
    '/notifications/:id/read',
    authenticate,
    requirePermission('notifications:mark-read'),
    validate({ params: notificationIdParams }),
    handlers.markNotificationRead,
  );

  router.get(
    '/users/me/notification-preferences',
    authenticate,
    requirePermission('notifications:read-preferences'),
    handlers.getNotificationPreferences,
  );
  router.put(
    '/users/me/notification-preferences',
    authenticate,
    requirePermission('notifications:update-preferences'),
    validate({ body: notificationPreferencesBody }),
    handlers.updateNotificationPreferences,
  );

  return router;
}

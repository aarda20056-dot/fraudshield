// admin module: the feedback review queue and the risk thresholds. Every
// operation is x-role: admin; the permissions below exist only on that role.
// Routes here, handlers in handlers.js, request schemas in schemas.js and
// one mock per operationId under mocks/ (module pattern: docs/api-conventions.md).
import { Router } from 'express';
import { createHandlers } from './handlers.js';
import {
  feedbackIdParams,
  listFeedbackQuery,
  reviewFeedbackBody,
  settingsBody,
} from './schemas.js';

export function createRouter(deps) {
  const { authenticate, requirePermission, validate } = deps;
  const handlers = createHandlers(deps);
  const router = Router();

  router.get(
    '/admin/feedback',
    authenticate,
    requirePermission('admin:read-feedback'),
    validate({ query: listFeedbackQuery }),
    handlers.listAdminFeedback,
  );
  router.patch(
    '/admin/feedback/:id',
    authenticate,
    requirePermission('admin:review-feedback'),
    validate({ params: feedbackIdParams, body: reviewFeedbackBody }),
    handlers.reviewAdminFeedback,
  );
  router.get(
    '/admin/settings',
    authenticate,
    requirePermission('admin:read-settings'),
    handlers.getAdminSettings,
  );
  router.put(
    '/admin/settings',
    authenticate,
    requirePermission('admin:update-settings'),
    validate({ body: settingsBody }),
    handlers.updateAdminSettings,
  );

  return router;
}

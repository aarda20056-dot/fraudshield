// education module: published awareness articles about scam types.
// Routes here, handlers in handlers.js and one mock per operationId under
// mocks/ (module pattern: docs/api-conventions.md).
import { Router } from 'express';
import { createHandlers } from './handlers.js';

export function createRouter(deps) {
  const { authenticate, requirePermission } = deps;
  const handlers = createHandlers(deps);
  const router = Router();

  router.get(
    '/education-contents',
    authenticate,
    requirePermission('education:read'),
    handlers.listEducationContents,
  );
  router.get(
    '/education-contents/:slug',
    authenticate,
    requirePermission('education:read'),
    handlers.getEducationContent,
  );

  return router;
}

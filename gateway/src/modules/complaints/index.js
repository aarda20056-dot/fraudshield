// complaints module: report a message's sender to the institution service,
// list the caller's complaints and read one with its raw SOAP envelopes.
// Follows the module pattern of docs/api-conventions.md: routes here,
// handlers in handlers.js, request schemas in schemas.js and one mock per
// operationId under mocks/.
import { Router } from 'express';
import { createHandlers } from './handlers.js';
import { complaintIdParams, createComplaintBody } from './schemas.js';

export function createRouter(deps) {
  const { authenticate, requirePermission, validate } = deps;
  const handlers = createHandlers(deps);
  const router = Router();

  // Every operation is x-role: user: authenticate, then its x-permission.
  router.post(
    '/complaints',
    authenticate,
    requirePermission('complaints:create'),
    validate({ body: createComplaintBody }),
    handlers.createComplaint,
  );
  router.get(
    '/complaints',
    authenticate,
    requirePermission('complaints:list'),
    handlers.listComplaints,
  );
  router.get(
    '/complaints/:id',
    authenticate,
    requirePermission('complaints:read'),
    validate({ params: complaintIdParams }),
    handlers.getComplaint,
  );

  return router;
}

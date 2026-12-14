// family module: family groups, invites, membership and guardian alerts.
// Follows the module pattern (docs/api-conventions.md): routes here, handlers
// in handlers.js, request schemas in schemas.js. Every operation is x-role: user.
// Since K3-07 the group, invite and membership operations work on the store,
// and since K3-09 GET /family-alerts as well (messages of protected members).
import { Router } from 'express';
import { createHandlers } from './handlers.js';
import { createGroupBody, groupIdParams, inviteBody, inviteTokenParams, memberParams } from './schemas.js';

/** The handlers answer from the store, so the contract test does not compare bodies with the examples. */
export const servesMocks = false;

export function createRouter(deps) {
  const { authenticate, requirePermission, validate } = deps;
  const handlers = createHandlers(deps);
  const router = Router();

  router.post(
    '/family-groups',
    authenticate,
    requirePermission('family:create-group'),
    validate({ body: createGroupBody }),
    handlers.createFamilyGroup,
  );
  router.get(
    '/family-groups/mine',
    authenticate,
    requirePermission('family:read-group'),
    handlers.getMyFamilyGroups,
  );
  router.post(
    '/family-groups/:id/invites',
    authenticate,
    requirePermission('family:invite'),
    validate({ params: groupIdParams, body: inviteBody }),
    handlers.inviteFamilyMember,
  );
  router.post(
    '/family-invites/:token/accept',
    authenticate,
    requirePermission('family:accept-invite'),
    validate({ params: inviteTokenParams }),
    handlers.acceptFamilyInvite,
  );
  router.delete(
    '/family-groups/:id/members/:userId',
    authenticate,
    requirePermission('family:remove-member'),
    validate({ params: memberParams }),
    handlers.removeFamilyMember,
  );
  router.get(
    '/family-alerts',
    authenticate,
    requirePermission('family:read-alerts'),
    handlers.listFamilyAlerts,
  );

  return router;
}

// family module: family groups, invites, membership and guardian alerts.
// Follows the module pattern (docs/api-conventions.md): routes here, handlers
// in handlers.js, request schemas in schemas.js and one mock per operationId
// under mocks/. Every operation is x-role: user.
import { Router } from 'express';
import { createHandlers } from './handlers.js';
import { createGroupBody, groupIdParams, inviteBody, inviteTokenParams, memberParams } from './schemas.js';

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

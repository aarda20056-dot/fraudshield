// Request schemas of the family module, mirroring components.schemas in the
// contract (CreateFamilyGroupRequest, FamilyInviteRequest and the path
// parameters).
import { z } from 'zod';
import { idParamsSchema, objectIdSchema } from '../../lib/schemas.js';

/** Path parameters of /family-groups/{id}/invites. */
export const groupIdParams = idParamsSchema;

/** Path parameters of /family-groups/{id}/members/{userId}. */
export const memberParams = idParamsSchema.extend({ userId: objectIdSchema });

/** Body of POST /family-groups (CreateFamilyGroupRequest). */
export const createGroupBody = z.strictObject({
  name: z.string().min(1).max(80),
});

/** Path parameters of /family-invites/{token}/accept: the single-use invite token. */
export const inviteTokenParams = z.object({ token: z.string().min(16).max(128) });

export const inviteBody = z.strictObject({
  email: z.email().max(254),
});

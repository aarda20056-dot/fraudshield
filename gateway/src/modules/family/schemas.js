// Request schemas of the family module, mirroring components.schemas in the
// contract. Only FamilyInviteRequest is defined so far; the remaining request
// and response schemas arrive with the module owner's contract change (the
// operations are x-status: draft until then).
import { z } from 'zod';
import { idParamsSchema, objectIdSchema } from '../../lib/schemas.js';

/** Path parameters of /family-groups/{id}/invites. */
export const groupIdParams = idParamsSchema;

/** Path parameters of /family-groups/{id}/members/{userId}. */
export const memberParams = idParamsSchema.extend({ userId: objectIdSchema });

/** Path parameters of /family-invites/{token}/accept: the single-use invite token. */
export const inviteTokenParams = z.object({ token: z.string().min(16).max(128) });

export const inviteBody = z.strictObject({
  email: z.email().max(254),
});

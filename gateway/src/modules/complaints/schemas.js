// Request schemas of the complaints module, mirroring the contract
// (components.schemas.CreateComplaintRequest and the IdPath parameter).
import { z } from 'zod';
import { idParamsSchema, objectIdSchema } from '../../lib/schemas.js';

/** Path parameters of /complaints/{id}: a MongoDB ObjectId. */
export const complaintIdParams = idParamsSchema;

// Strict object: the contract sets additionalProperties: false.
export const createComplaintBody = z.strictObject({
  messageId: objectIdSchema,
});

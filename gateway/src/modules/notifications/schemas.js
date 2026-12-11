// Request schemas of the notifications module, mirroring the contract:
// the IdPath parameter (ObjectId) and components.schemas.NotificationPreferences.
// The body is a strict object: all three flags are required and unknown
// fields are a 400.
import { z } from 'zod';
import { idParamsSchema } from '../../lib/schemas.js';

export const notificationIdParams = idParamsSchema;

export const notificationPreferencesBody = z.strictObject({
  email: z.boolean(),
  inApp: z.boolean(),
  shareMessageText: z.boolean(),
});

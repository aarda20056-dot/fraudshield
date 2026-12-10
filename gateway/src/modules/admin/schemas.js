// Request schemas of the admin module, mirroring the contract: the `status`
// filter of GET /admin/feedback (FeedbackStatus), the `id` path parameter
// (ObjectId), the inline body of PATCH /admin/feedback/{id} and Settings.
// Strict objects: unknown fields are a 400, which is what keeps any key other
// than the two risk thresholds out of PUT /admin/settings.
import { z } from 'zod';
import { paginationQuerySchema } from '../../lib/pagination.js';
import { FEEDBACK_STATUSES, idParamsSchema } from '../../lib/schemas.js';

export const MEDIUM_THRESHOLD = 'risk.mediumThreshold';
export const HIGH_THRESHOLD = 'risk.highThreshold';

export const listFeedbackQuery = paginationQuerySchema.extend({
  status: z.enum(FEEDBACK_STATUSES).optional(),
});

export const feedbackIdParams = idParamsSchema;

export const reviewFeedbackBody = z.strictObject({
  status: z.enum(['approved', 'rejected']),
});

// Both keys are optional in the contract. When both are sent the rule
// 0 < risk.mediumThreshold < risk.highThreshold <= 100 is checked here; a
// single key can only be checked against the stored value, which needs the
// settings collection.
export const settingsBody = z
  .strictObject({
    [MEDIUM_THRESHOLD]: z.number().int().min(1).max(99).optional(),
    [HIGH_THRESHOLD]: z.number().int().min(2).max(100).optional(),
  })
  .refine(
    (settings) =>
      settings[MEDIUM_THRESHOLD] === undefined ||
      settings[HIGH_THRESHOLD] === undefined ||
      settings[MEDIUM_THRESHOLD] < settings[HIGH_THRESHOLD],
    { path: [HIGH_THRESHOLD], message: 'risk.mediumThreshold değerinden büyük olmalı' },
  );

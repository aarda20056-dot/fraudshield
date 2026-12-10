// Request schema pieces shared by the modules, mirroring the contract's
// common components (ObjectId, IdPath, Label, RiskLevel, Channel,
// FeedbackStatus) and the way integers arrive in a query string.
// Enum values: docs/enums.md.
import { z } from 'zod';

/** MongoDB ObjectId as the contract writes it: 24 lowercase hex characters. */
export const OBJECT_ID_PATTERN = /^[0-9a-f]{24}$/;

const OBJECT_ID_MESSAGE = '24 karakterlik küçük harfli onaltılık bir kimlik olmalı';

export const objectIdSchema = z
  .string({ error: OBJECT_ID_MESSAGE })
  .regex(OBJECT_ID_PATTERN, OBJECT_ID_MESSAGE);

/** Path parameters of the routes that take the contract's IdPath parameter (`/:id`). */
export const idParamsSchema = z.object({ id: objectIdSchema });

export const LABELS = Object.freeze(['normal', 'advertisement', 'fraud']);
export const RISK_LEVELS = Object.freeze(['low', 'medium', 'high']);
export const CHANNELS = Object.freeze(['sms', 'whatsapp', 'email']);
export const FEEDBACK_STATUSES = Object.freeze(['pending', 'approved', 'rejected']);

/**
 * An integer query parameter between `min` and `max`. Query values are
 * strings, so only plain digits are accepted and the result is a number.
 * Chain `.default(n)` or `.optional()` as the parameter needs.
 */
export function integerQuerySchema(min, max, message = `${min} ile ${max} arasında bir tam sayı olmalı`) {
  return z
    .string({ error: message })
    .regex(/^[0-9]{1,9}$/, message)
    .transform(Number)
    .pipe(z.number().int().min(min, message).max(max, message));
}

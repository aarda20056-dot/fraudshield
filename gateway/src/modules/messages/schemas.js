// Request schemas of the messages module, mirroring the contract:
// AnalyzeRequest, FeedbackRequest, the IdPath parameter and the query
// parameters of GET /messages. Bodies are strict objects: unknown fields are
// a 400.
import { z } from 'zod';
import { paginationQuerySchema } from '../../lib/pagination.js';
import { CHANNELS, idParamsSchema, LABELS, RISK_LEVELS } from '../../lib/schemas.js';

/** Path parameters of /messages/{id}: a MongoDB ObjectId. */
export const messageIdParams = idParamsSchema;

export const analyzeBody = z.strictObject({
  text: z.string().min(1).max(2000),
  // 254 = WSDL CreateComplaint.reportedNumber, which carries this value when the message is reported.
  sender: z.string().max(254).nullable().optional(),
  channel: z.enum(CHANNELS),
});

// `from` and `to` are calendar days (YYYY-MM-DD), so comparing the strings
// compares the dates.
export const listMessagesQuery = paginationQuerySchema
  .extend({
    label: z.enum(LABELS).optional(),
    riskLevel: z.enum(RISK_LEVELS).optional(),
    from: z.iso.date().optional(),
    to: z.iso.date().optional(),
    q: z.string().min(1).max(100).optional(),
  })
  .refine(({ from, to }) => !from || !to || to >= from, {
    path: ['to'],
    message: '`from` değerinden önce olamaz',
  });

export const feedbackBody = z
  .strictObject({
    isCorrect: z.boolean(),
    suggestedLabel: z.enum(LABELS).nullable().optional(),
    note: z.string().max(500).nullable().optional(),
  })
  .refine(({ isCorrect, suggestedLabel }) => isCorrect || (suggestedLabel ?? null) !== null, {
    path: ['suggestedLabel'],
    message: 'isCorrect false iken zorunludur',
  });

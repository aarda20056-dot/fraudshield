// messages module: analyze a message, list and read the caller's own
// messages, give feedback on an analysis result. Follows the module pattern
// of docs/api-conventions.md: routes here, handlers in handlers.js, request
// schemas in schemas.js and one mock per operationId under mocks/.
import { Router } from 'express';
import { ANALYZE_WINDOW_MS, analyzeKey, createRateLimit } from '../../middleware/rateLimit.js';
import { createHandlers } from './handlers.js';
import { analyzeBody, feedbackBody, listMessagesQuery, messageIdParams } from './schemas.js';

export function createRouter(deps) {
  const { authenticate, requirePermission, validate, config } = deps;
  const handlers = createHandlers(deps);
  const router = Router();
  const analyzeLimit = createRateLimit({ max: config.analyzeRateLimit, windowMs: ANALYZE_WINDOW_MS, key: analyzeKey });

  // Every operation is x-role: user: authenticate, then its x-permission.
  router.post(
    '/messages/analyze',
    authenticate,
    requirePermission('messages:analyze'),
    analyzeLimit,
    validate({ body: analyzeBody }),
    handlers.analyzeMessage,
  );
  router.get(
    '/messages',
    authenticate,
    requirePermission('messages:list'),
    validate({ query: listMessagesQuery }),
    handlers.listMessages,
  );
  router.get(
    '/messages/:id',
    authenticate,
    requirePermission('messages:read'),
    validate({ params: messageIdParams }),
    handlers.getMessage,
  );
  router.post(
    '/messages/:id/feedback',
    authenticate,
    requirePermission('messages:feedback'),
    validate({ params: messageIdParams, body: feedbackBody }),
    handlers.submitMessageFeedback,
  );

  return router;
}

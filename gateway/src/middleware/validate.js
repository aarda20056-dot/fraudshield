import { parseOrThrow } from '../lib/validation.js';

/**
 * Request validation with zod:
 *
 *   router.post('/things', validate({ body: schema }), handler)
 *   router.get('/things', validate({ query: schema, params: schema }), handler)
 *
 * The parsed (and transformed) values are available as `req.validated.body`,
 * `req.validated.query` and `req.validated.params`; `req.body` is replaced
 * with the parsed body as well. A failure is a 400 VALIDATION_ERROR whose
 * details are `{ issues: [{ path, message }] }`. Use `z.strictObject` for
 * bodies: the contract rejects unknown fields.
 */
export function validate({ body, query, params } = {}) {
  return function validateRequest(req, res, next) {
    const validated = { ...req.validated };
    if (params) validated.params = parseOrThrow(params, req.params ?? {});
    if (query) validated.query = parseOrThrow(query, req.query ?? {});
    if (body) {
      validated.body = parseOrThrow(body, req.body ?? {});
      req.body = validated.body;
    }
    req.validated = validated;
    next();
  };
}

// HTTP client of the internal link-check service (POST /internal/link-check).
//
// The analysis never fails because of link-check (docs/api-conventions.md §6):
// when the service is down, slow (3 s), answers with an error or with a body
// of the wrong shape, every URL comes back as { verdict: 'unknown', source: null }.
// That pair appears nowhere else: link-check itself always names a source.
import { z } from 'zod';
import { REQUEST_ID_HEADER } from '../middleware/requestId.js';

export const LINK_CHECK_TIMEOUT_MS = 3_000;

const resultSchema = z.object({
  url: z.string(),
  verdict: z.enum(['clean', 'malicious', 'unknown']),
  source: z.enum(['blacklist', 'cache', 'safe_browsing']),
});
const responseSchema = z.object({ results: z.array(resultSchema) });

const unknownFor = (urls) => urls.map((url) => ({ url, verdict: 'unknown', source: null }));

/**
 * @param {object} options
 * @param {string} options.baseUrl     e.g. http://link-check:3001
 * @param {number} [options.timeoutMs] whole-request deadline, 3 s by default
 * @param {object} [options.logger]    pino logger; failures are logged at warn
 * @param {Function} [options.fetch]   injectable for tests
 */
export function createLinkCheckClient({
  baseUrl,
  timeoutMs = LINK_CHECK_TIMEOUT_MS,
  logger,
  fetch: fetchImpl = globalThis.fetch,
}) {
  const endpoint = new URL('/internal/link-check', baseUrl).href;

  /**
   * Verdicts for `urls`, in the same order. Never throws.
   *
   * @param {string[]} urls
   * @param {{ requestId?: string, log?: object }} [context] request id to forward and request logger
   */
  async function check(urls, { requestId, log = logger } = {}) {
    if (urls.length === 0) return [];
    const fail = (reason, extra = {}) => {
      log?.warn({ reason, urls: urls.length, ...extra }, 'link-check unavailable, verdicts are unknown');
      return unknownFor(urls);
    };

    let res;
    try {
      res = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(requestId && { [REQUEST_ID_HEADER]: requestId }),
        },
        body: JSON.stringify({ urls }),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (err) {
      return fail(err.name === 'TimeoutError' ? 'timeout' : 'unreachable', { error: err.name });
    }

    if (!res.ok) return fail('error status', { status: res.status });

    let parsed;
    try {
      parsed = responseSchema.safeParse(await res.json());
    } catch (err) {
      return fail(err.name === 'TimeoutError' ? 'timeout' : 'invalid body');
    }
    const results = parsed.success ? parsed.data.results : null;
    if (!results || results.length !== urls.length || results.some((r, i) => r.url !== urls[i])) {
      return fail('unexpected body');
    }
    return results;
  }

  return { check };
}

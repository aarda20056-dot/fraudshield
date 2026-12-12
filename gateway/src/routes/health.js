// GET /health (root, outside /api/v1, no authentication).
// Response: components.schemas.Health in the contract; rules in
// docs/api-conventions.md, section 8.

import { withTimeout } from '../lib/timeout.js';

const SERVICE_STATES = new Set(['up', 'down']);
export const DEFAULT_HEALTH_CHECK_TIMEOUT_MS = 1_500;

// A check that throws, rejects or does not answer in time reports 'down':
// /health itself always answers.
async function readState(check, timeoutMs) {
  try {
    const state = await withTimeout(Promise.resolve().then(check), timeoutMs, 'health check');
    return SERVICE_STATES.has(state) ? state : null;
  } catch {
    return 'down';
  }
}

/**
 * `mongoStatus()` returns (or resolves to) 'up', 'down' or null (not checked).
 * Independent checks share the same timeout budget.
 */
export function createHealthHandler({
  config,
  mongoStatus = () => null,
  classifier,
  checkTimeoutMs = DEFAULT_HEALTH_CHECK_TIMEOUT_MS,
}) {
  return async function health(req, res) {
    const [mongo, mlService, modelVersion, complaintSoap] = await Promise.all([
      readState(mongoStatus, checkTimeoutMs),
      readState(() => classifier?.status(), checkTimeoutMs),
      withTimeout(Promise.resolve().then(() => classifier?.modelVersion()), checkTimeoutMs, 'model version').catch(() => null),
      readState(async () => {
        if (!config.complaintSoapUrl) return null;
        const response = await fetch(new URL('/health', config.complaintSoapUrl), {
          headers: { 'X-Request-Id': req.id },
          signal: AbortSignal.timeout(checkTimeoutMs),
          redirect: 'error',
        });
        await response.body?.cancel();
        return response.status === 200 ? 'up' : 'down';
      }, checkTimeoutMs),
    ]);
    const services = {
      mongo,
      mlService,
      linkCheck: null,
      notification: null,
      complaintSoap,
    };
    const degraded = Object.values(services).includes('down');
    res.json({
      status: degraded ? 'degraded' : 'ok',
      modes: { modelBackend: config.modelBackend, safeBrowsingMode: null },
      modelVersion: modelVersion ?? null,
      services,
    });
  };
}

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
 * Checks that are not wired yet report null: mlService (K2-06), linkCheck
 * and modes.safeBrowsingMode (read from link-check's own /health, K2-07),
 * notification and complaintSoap (K2-10), modelVersion (model_versions).
 */
export function createHealthHandler({
  config,
  mongoStatus = () => null,
  classifier,
  checkTimeoutMs = DEFAULT_HEALTH_CHECK_TIMEOUT_MS,
}) {
  return async function health(req, res) {
    const [mongo, mlService, modelVersion] = await Promise.all([
      readState(mongoStatus, checkTimeoutMs),
      readState(() => classifier?.status(), checkTimeoutMs),
      withTimeout(Promise.resolve().then(() => classifier?.modelVersion()), checkTimeoutMs, 'model version').catch(() => null),
    ]);
    const services = {
      mongo,
      mlService,
      linkCheck: null,
      notification: null,
      complaintSoap: null,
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

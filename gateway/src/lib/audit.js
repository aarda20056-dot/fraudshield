// writeAuditLog: the one way modules write audit_logs (auth now; complaints
// and Kişi 4's admin module later). Passwords and tokens are never written.
// Auditing must not break the request it records, so a failed write is
// logged and swallowed.

/**
 * @param {object} deps
 * @param {object} deps.store   store from src/data (auditLogs.insert)
 * @param {object} [deps.log]   request logger (req.log)
 * @param {object} entry
 * @param {string} entry.action          <module>.<operation>[.<result>], e.g. auth.login.success
 * @param {string|null} [entry.actorId]  user id or null when unknown
 * @param {string|null} [entry.actorRole]
 * @param {{type: string, id: string|null}} [entry.resource]
 * @param {object} [entry.details]
 * @param {object} [entry.req]           the request: requestId and ip are taken from it
 * @param {Date} [entry.at]
 */
export async function writeAuditLog({ store, log }, { action, actorId = null, actorRole = null, resource, details = {}, req, at = new Date() }) {
  try {
    await store.auditLogs.insert({
      actorId,
      actorRole,
      action,
      resource: resource ?? { type: 'none', id: null },
      details,
      requestId: req?.id,
      ip: req?.ip,
      at,
    });
  } catch (err) {
    log?.error({ err, action }, 'audit log could not be written');
  }
}

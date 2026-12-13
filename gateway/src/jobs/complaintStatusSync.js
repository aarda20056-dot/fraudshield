// Complaint status sync (K3-08): every 60 s, asks the institution's SOAP
// service for the status of each open complaint (received | in_review) and
// records a change on the complaint: complaints.status, a statusHistory[] row
// and a COMPLAINT_STATUS_CHANGED notification to the complaint's owner.
//
//   - One round at a time: a tick that finds the previous round still running
//     is skipped.
//   - A round has its own request id, sent as X-Request-Id both with
//     GetComplaintStatus and with the notification, so the three logs match.
//   - When the institution cannot be reached (no connection, timeout), the
//     round stops and is only logged: a complaint is never set to failed
//     here. The next round tries again.
//   - A failed notification does not stop the sync; it is logged.
//   - Order: a round takes the `batchSize` open complaints asked least
//     recently (lastSyncedAt, never asked first) and stamps each one it asks,
//     so with more open complaints than one batch every one is asked in turn.
//   - statusHistory[].at of a synced row is the institution's updatedAt
//     (docs/soap-examples.md §6), not the gateway's clock.
import { randomUUID } from 'node:crypto';
import { ComplaintFaultError } from '../clients/complaintSoapClient.js';

export const SYNC_INTERVAL_MS = 60_000;
export const SYNC_BATCH_SIZE = 100;

/** Institution status (WSDL) -> complaints.status (docs/enums.md). */
export const STATUS_FROM_INSTITUTION = Object.freeze({
  RECEIVED: 'received',
  IN_REVIEW: 'in_review',
  RESOLVED: 'resolved',
  REJECTED: 'rejected',
});

/**
 * @param {object} deps
 * @param {object} deps.store               src/data store (complaints.listOpenForSync, applyStatusChange, markSynced)
 * @param {object} deps.complaintSoapClient src/clients/complaintSoapClient.js
 * @param {object} deps.notificationClient  src/clients/notificationServiceClient.js
 * @param {import('pino').Logger} deps.logger
 * @param {number} [deps.intervalMs]
 * @param {number} [deps.batchSize]
 * @param {() => Date} [deps.now]
 */
export function createComplaintStatusSync({
  store,
  complaintSoapClient,
  notificationClient,
  logger,
  intervalMs = SYNC_INTERVAL_MS,
  batchSize = SYNC_BATCH_SIZE,
  now = () => new Date(),
}) {
  let running = false;
  let timer = null;

  async function notifyOwner(complaint, status, requestId, log) {
    try {
      await notificationClient.send(
        {
          eventType: 'COMPLAINT_STATUS_CHANGED',
          userId: complaint.userId,
          payload: { complaintId: complaint.id, complaintNo: complaint.complaintNo, status },
        },
        { requestId },
      );
      return true;
    } catch (err) {
      log.warn({ complaintId: complaint.id, reason: err.message }, 'complaint status notification failed');
      return false;
    }
  }

  /** The institution's updatedAt when it is a valid date, else the gateway's clock. */
  function institutionTime(answer, log, complaint) {
    const at = answer.updatedAt instanceof Date ? answer.updatedAt : new Date(answer.updatedAt);
    if (!Number.isNaN(at.getTime())) return at;
    log.warn({ complaintId: complaint.id, updatedAt: String(answer.updatedAt) }, 'complaint status sync: invalid institution updatedAt, using now');
    return now();
  }

  /** Syncs one complaint and counts the outcome in `summary`. Throws when the institution is unreachable. */
  async function syncOne(complaint, requestId, summary, log) {
    let answer;
    try {
      answer = await complaintSoapClient.getComplaintStatus(complaint.complaintNo, { requestId });
    } catch (err) {
      if (!(err instanceof ComplaintFaultError)) throw err;
      await store.complaints.markSynced({ id: complaint.id, at: now() });
      // The institution does not know the number, or refused it: this
      // complaint is skipped, the others go on.
      log.error({ complaintId: complaint.id, complaintNo: complaint.complaintNo, faultCode: err.faultCode }, 'complaint status sync: fault');
      summary.faults += 1;
      return;
    }

    await store.complaints.markSynced({ id: complaint.id, at: now() });
    const status = STATUS_FROM_INSTITUTION[answer.status];
    if (!status) {
      log.error({ complaintId: complaint.id, institutionStatus: answer.status }, 'complaint status sync: unknown status');
      summary.faults += 1;
      return;
    }
    if (status === complaint.status) return;

    const changed = await store.complaints.applyStatusChange({
      id: complaint.id,
      from: complaint.status,
      to: status,
      at: institutionTime(answer, log, complaint),
      note: `GetComplaintStatus: ${answer.status}`,
    });
    if (!changed) return; // changed meanwhile by someone else; the next round sees it
    summary.changed += 1;
    log.info({ complaintId: complaint.id, complaintNo: complaint.complaintNo, from: complaint.status, to: status }, 'complaint status changed');
    if (await notifyOwner(complaint, status, requestId, log)) summary.notified += 1;
  }

  /** One round. Resolves to a summary; { skipped: true } when a round is already running. */
  async function runOnce() {
    if (running) return { skipped: true };
    running = true;
    const requestId = randomUUID();
    const log = logger.child({ requestId, job: 'complaint-status-sync' });
    const summary = { checked: 0, changed: 0, notified: 0, faults: 0, unreachable: false };
    try {
      const open = await store.complaints.listOpenForSync({ limit: batchSize });
      for (const complaint of open) {
        summary.checked += 1;
        try {
          // One request at a time: the institution's service is not flooded.
          await syncOne(complaint, requestId, summary, log);
        } catch (err) {
          summary.unreachable = true;
          log.warn({ reason: err.message, checked: summary.checked, open: open.length }, 'complaint status sync stopped: institution unreachable');
          break;
        }
      }
      if (summary.changed > 0 || summary.faults > 0) log.info(summary, 'complaint status sync round');
      return summary;
    } catch (err) {
      log.error({ err }, 'complaint status sync round failed');
      return { ...summary, error: err.message };
    } finally {
      running = false;
    }
  }

  return {
    runOnce,
    start() {
      if (timer) return;
      timer = setInterval(() => void runOnce(), intervalMs);
      timer.unref();
    },
    stop() {
      clearInterval(timer);
      timer = null;
    },
  };
}

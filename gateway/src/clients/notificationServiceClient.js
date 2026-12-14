// Client of the internal notification service (docs/notification-contract.md):
// POST /internal/notifications {eventType, userId, payload} -> 202
// {notificationIds[], recipientCount}.
//
// send() throws NotificationServiceError when the service is unreachable,
// slow (2 s, contract §1) or answers anything but a valid 202, so that the
// caller decides what a failed notification means: the family invite is
// rolled back (K3-07), the risk analysis only records familyNotified: false.
// The payload may carry an invite token, so it is never logged here.
//
// markRead() and markAllRead() forward the read marks to the internal read
// endpoints (contract §5): the notification service is the only writer of
// `readAt`. A 404 there (no such record, someone else's, or not in_app)
// becomes NotificationNotFoundError; anything else that is not a valid 200
// is a NotificationServiceError.

export const NOTIFICATION_TIMEOUT_MS = 2_000;

export class NotificationServiceError extends Error {
  constructor(reason, options) {
    super(`notification service: ${reason}`, options);
    this.name = 'NotificationServiceError';
  }
}

export class NotificationNotFoundError extends Error {
  constructor() {
    super('notification service: notification not found');
    this.name = 'NotificationNotFoundError';
  }
}

const isValidAnswer = (body) =>
  Array.isArray(body?.notificationIds) &&
  body.notificationIds.every((id) => typeof id === 'string') &&
  Number.isSafeInteger(body.recipientCount) &&
  body.recipientCount >= 0;

/**
 * @param {object} options
 * @param {string} options.baseUrl       e.g. http://notification:3002 (config.notificationUrl)
 * @param {Function} [options.fetchImpl] fetch, replaced in tests
 * @param {number} [options.timeoutMs]
 */
export function createNotificationClient({ baseUrl, fetchImpl = fetch, timeoutMs = NOTIFICATION_TIMEOUT_MS }) {
  const endpoint = new URL('/internal/notifications', baseUrl);

  async function call(url, method, body, requestId) {
    try {
      return await fetchImpl(url, {
        method,
        headers: { 'Content-Type': 'application/json', ...(requestId && { 'X-Request-Id': requestId }) },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
        redirect: 'error',
      });
    } catch (err) {
      throw new NotificationServiceError(err.name === 'TimeoutError' ? 'timeout' : 'unreachable', { cause: err });
    }
  }

  // A 200 with a JSON body that passes `isValid`; 404 when `notFoundIs404`.
  async function expect200(response, isValid, { notFoundIs404 = false } = {}) {
    if (response.status !== 200) {
      await response.body?.cancel();
      if (notFoundIs404 && response.status === 404) throw new NotificationNotFoundError();
      throw new NotificationServiceError(`status ${response.status}`);
    }
    const body = await response.json().catch(() => null);
    if (!isValid(body)) throw new NotificationServiceError('invalid response body');
    return body;
  }

  return {
    /**
     * @param {{eventType: string, userId: string, payload: object}} event
     * @param {{requestId?: string}} [context]  forwarded as X-Request-Id
     * @returns {Promise<{notificationIds: string[], recipientCount: number}>}
     */
    async send({ eventType, userId, payload }, { requestId } = {}) {
      let response;
      try {
        response = await fetchImpl(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...(requestId && { 'X-Request-Id': requestId }) },
          body: JSON.stringify({ eventType, userId, payload }),
          signal: AbortSignal.timeout(timeoutMs),
          redirect: 'error',
        });
      } catch (err) {
        throw new NotificationServiceError(err.name === 'TimeoutError' ? 'timeout' : 'unreachable', { cause: err });
      }
      if (response.status !== 202) {
        await response.body?.cancel();
        throw new NotificationServiceError(`status ${response.status}`);
      }
      const body = await response.json().catch(() => null);
      if (!isValidAnswer(body)) throw new NotificationServiceError('invalid response body');
      return { notificationIds: body.notificationIds, recipientCount: body.recipientCount };
    },

    /**
     * PATCH /internal/notifications/:id/read {userId} -> 200 {id, readAt}
     * @returns {Promise<{id: string, readAt: string}>}
     */
    async markRead(id, userId, { requestId } = {}) {
      const url = new URL(`/internal/notifications/${encodeURIComponent(id)}/read`, baseUrl);
      const body = await expect200(
        await call(url, 'PATCH', { userId }, requestId),
        (b) => typeof b?.id === 'string' && typeof b.readAt === 'string',
        { notFoundIs404: true },
      );
      return { id: body.id, readAt: body.readAt };
    },

    /**
     * POST /internal/notifications/read-all {userId} -> 200 {updatedCount}
     * @returns {Promise<{updatedCount: number}>}
     */
    async markAllRead(userId, { requestId } = {}) {
      const url = new URL('/internal/notifications/read-all', baseUrl);
      const body = await expect200(
        await call(url, 'POST', { userId }, requestId),
        (b) => Number.isSafeInteger(b?.updatedCount) && b.updatedCount >= 0,
      );
      return { updatedCount: body.updatedCount };
    },
  };
}

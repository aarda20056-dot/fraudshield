// Client of the internal notification service (docs/notification-contract.md):
// POST /internal/notifications {eventType, userId, payload} -> 202
// {notificationIds[], recipientCount}.
//
// send() throws NotificationServiceError when the service is unreachable,
// slow (2 s, contract §1) or answers anything but a valid 202, so that the
// caller decides what a failed notification means: the family invite is
// rolled back (K3-07), the risk analysis only records familyNotified: false.
// The payload may carry an invite token, so it is never logged here.

export const NOTIFICATION_TIMEOUT_MS = 2_000;

export class NotificationServiceError extends Error {
  constructor(reason, options) {
    super(`notification service: ${reason}`, options);
    this.name = 'NotificationServiceError';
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
  };
}

// Handlers of the notifications module (K3-09).
//
//   - The gateway only reads the notifications collection: the list comes
//     from the store, newest first, in_app records of the signed-in user.
//   - Both "mark read" operations are forwarded with the user's id and the
//     request id to the notification service (PATCH /internal/notifications/
//     :id/read, POST /internal/notifications/read-all), the only writer of
//     `readAt` (notification-contract.md §5). Someone else's record is a 404
//     there and here; an unreachable service is a 502.
//   - The preferences live in users.preferences and are written only through
//     PUT /users/me/notification-preferences. The flat request body maps to
//     preferences.notifications.{email, inApp} and preferences.shareMessageText.
import { NotificationNotFoundError } from '../../clients/notificationServiceClient.js';
import { AppError, notFound, unauthorized } from '../../lib/errors.js';

// A user written before preferences existed reads as a new user (contract).
const DEFAULT_PREFERENCES = Object.freeze({ email: true, inApp: true, shareMessageText: false });

const notificationUnavailable = () =>
  new AppError(
    502,
    'NOTIFICATION_SERVICE_UNAVAILABLE',
    'Bildirim servisine şu an ulaşılamıyor. Lütfen biraz sonra tekrar deneyin.',
  );

/** users.preferences -> the flat NotificationPreferences of the contract. */
export function toPreferencesResponse(preferences) {
  return {
    email: preferences?.notifications?.email ?? DEFAULT_PREFERENCES.email,
    inApp: preferences?.notifications?.inApp ?? DEFAULT_PREFERENCES.inApp,
    shareMessageText: preferences?.shareMessageText ?? DEFAULT_PREFERENCES.shareMessageText,
  };
}

const toDate = (value) => (value instanceof Date ? value.toISOString() : value);

/** The Notification schema: no channel, status or delivery bookkeeping. */
const toNotificationResponse = ({ id, eventType, title, body, payload, readAt, createdAt }) => ({
  id,
  eventType,
  title: title ?? '',
  body: body ?? '',
  payload,
  readAt: readAt ? toDate(readAt) : null,
  createdAt: toDate(createdAt),
});

/** Handlers keyed by operationId. */
export function createHandlers({ store, notificationClient, parsePagination, now = () => new Date() }) {
  // A read mark the service could not take: 404 stays 404, the rest is 502.
  function forwardFailure(req, err) {
    if (err instanceof NotificationNotFoundError) return notFound('Bildirim bulunamadı.');
    req.log.warn({ reason: err.message }, 'read mark not forwarded: notification service failed');
    return notificationUnavailable();
  }

  async function signedInUser(req) {
    const user = await store.users.findById(req.user.id);
    if (!user) throw unauthorized();
    return user;
  }

  return {
    async listNotifications(req, res) {
      const { page, limit } = parsePagination(req.query);
      const { items, total } = await store.notifications.listInApp(req.user.id, { page, limit });
      // The store cut the page already; only the list envelope is built here.
      res.status(200).json({ items: items.map(toNotificationResponse), page, limit, total });
    },

    async markNotificationRead(req, res) {
      let result;
      try {
        result = await notificationClient.markRead(req.validated.params.id, req.user.id, { requestId: req.id });
      } catch (err) {
        throw forwardFailure(req, err);
      }
      res.status(200).json(result);
    },

    async markAllNotificationsRead(req, res) {
      let result;
      try {
        result = await notificationClient.markAllRead(req.user.id, { requestId: req.id });
      } catch (err) {
        throw forwardFailure(req, err);
      }
      res.status(200).json(result);
    },

    async getNotificationPreferences(req, res) {
      const user = await signedInUser(req);
      res.status(200).json(toPreferencesResponse(user.preferences));
    },

    async updateNotificationPreferences(req, res) {
      const { email, inApp, shareMessageText } = req.validated.body;
      // Other keys a future version may keep under preferences are left as they are.
      const current = (await signedInUser(req)).preferences ?? {};
      const preferences = {
        ...current,
        notifications: { ...current.notifications, email, inApp },
        shareMessageText,
      };
      const user = await store.users.updatePreferences(req.user.id, preferences, now());
      if (!user) throw unauthorized();
      req.log.info({ email, inApp, shareMessageText }, 'notification preferences updated');
      res.status(200).json(toPreferencesResponse(user.preferences));
    },
  };
}

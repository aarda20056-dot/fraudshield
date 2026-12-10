// Phase 1 handlers of the notifications module (draft operations): no
// database and no call to the notification service. Each handler answers with
// the contract's success status and a mock body (mocks/<operationId>.json).
//
// Later phases: the gateway only reads the notifications collection. The list
// and both "mark read" operations are forwarded to the notification service
// (PATCH /internal/notifications/:id/read, POST /internal/notifications/read-all),
// which is the only writer of `readAt`. The preferences live in
// users.preferences and are written only through the PUT operation here.
import getNotificationPreferencesMock from './mocks/getNotificationPreferences.json' with { type: 'json' };
import listNotificationsMock from './mocks/listNotifications.json' with { type: 'json' };
import markAllNotificationsReadMock from './mocks/markAllNotificationsRead.json' with { type: 'json' };
import markNotificationReadMock from './mocks/markNotificationRead.json' with { type: 'json' };
import updateNotificationPreferencesMock from './mocks/updateNotificationPreferences.json' with { type: 'json' };

/** Handlers keyed by operationId. */
export function createHandlers({ paginate, parsePagination }) {
  return {
    listNotifications(req, res) {
      const { items, total } = listNotificationsMock;
      res.status(200).json(paginate(items, { ...parsePagination(req.query), total }));
    },

    // The success body of the two "mark read" operations is not in the
    // contract yet (K3-02); these mock bodies are placeholders.
    markNotificationRead(req, res) {
      res.status(200).json({ ...markNotificationReadMock, id: req.validated.params.id });
    },

    markAllNotificationsRead(req, res) {
      res.status(200).json(markAllNotificationsReadMock);
    },

    getNotificationPreferences(req, res) {
      res.status(200).json(getNotificationPreferencesMock);
    },

    updateNotificationPreferences(req, res) {
      res.status(200).json(updateNotificationPreferencesMock);
    },
  };
}

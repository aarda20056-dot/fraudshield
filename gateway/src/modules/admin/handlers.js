// Handlers (controller) of the admin module. With the `admin` service
// (service.js, K4-09) they read and write user_feedback and settings, and
// every write leaves one audit_logs entry per changed record (actorId,
// action, resource, details {before, after}, requestId). Without the service
// (tests that build the app without MongoDB) each handler answers with the
// contract's example body (mocks/<operationId>.json).
import { writeAuditLog } from '../../lib/audit.js';
import getAdminSettingsMock from './mocks/getAdminSettings.json' with { type: 'json' };
import listAdminFeedbackMock from './mocks/listAdminFeedback.json' with { type: 'json' };
import reviewAdminFeedbackMock from './mocks/reviewAdminFeedback.json' with { type: 'json' };
import updateAdminSettingsMock from './mocks/updateAdminSettings.json' with { type: 'json' };

/** Handlers keyed by operationId. */
export function createHandlers({ paginate, admin, store }) {
  const audit = (req, entry) =>
    writeAuditLog({ store, log: req.log }, { actorId: req.user.id, actorRole: req.user.role, req, ...entry });

  return {
    async listAdminFeedback(req, res) {
      const { status, page, limit } = req.validated.query;
      if (admin) {
        res.status(200).json(await admin.listFeedback({ status, page, limit }));
        return;
      }
      const { items, total } = listAdminFeedbackMock;
      if (status) {
        // A filtered answer counts only the mock items that match.
        res.status(200).json(paginate(items.filter((item) => item.status === status), { page, limit }));
        return;
      }
      res.status(200).json(paginate(items, { page, limit, total }));
    },

    async reviewAdminFeedback(req, res) {
      if (admin) {
        const { id } = req.validated.params;
        const { status } = req.validated.body;
        const { feedback, before } = await admin.reviewFeedback(id, { status, reviewerId: req.user.id });
        await audit(req, {
          action: 'admin.feedback.review',
          resource: { type: 'user_feedback', id },
          details: {
            status,
            before: { status: before },
            after: { status, reviewedBy: feedback.reviewedBy, reviewedAt: feedback.reviewedAt },
          },
          at: feedback.reviewedAt,
        });
        res.status(200).json(feedback);
        return;
      }
      // The decision of the request is reflected; everything else is the example.
      res.status(200).json({ ...reviewAdminFeedbackMock, status: req.validated.body.status });
    },

    async getAdminSettings(req, res) {
      if (admin) {
        res.status(200).json(await admin.getSettings());
        return;
      }
      res.status(200).json(getAdminSettingsMock);
    },

    async updateAdminSettings(req, res) {
      if (admin) {
        const { settings, changes } = await admin.updateSettings(req.validated.body, { actorId: req.user.id });
        // One entry per changed key, as in the seed data (K4-05); an unchanged value writes nothing.
        for (const { key, before, after } of changes) {
          await audit(req, { action: 'admin.settings.update', resource: { type: 'settings', id: key }, details: { before, after } });
        }
        res.status(200).json(settings);
        return;
      }
      // The accepted values are echoed over the example, as the real update will do.
      res.status(200).json({ ...updateAdminSettingsMock, ...req.validated.body });
    },
  };
}

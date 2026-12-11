// Phase 1 handlers of the admin module: no database. Each handler answers
// with the contract's success status and example body
// (mocks/<operationId>.json). Reading and updating the user_feedback and
// settings collections replaces these bodies later without changing the
// routes; the 404 and 409 answers of the review operation arrive with them.
import getAdminSettingsMock from './mocks/getAdminSettings.json' with { type: 'json' };
import listAdminFeedbackMock from './mocks/listAdminFeedback.json' with { type: 'json' };
import reviewAdminFeedbackMock from './mocks/reviewAdminFeedback.json' with { type: 'json' };
import updateAdminSettingsMock from './mocks/updateAdminSettings.json' with { type: 'json' };

/** Handlers keyed by operationId. */
export function createHandlers({ paginate }) {
  return {
    listAdminFeedback(req, res) {
      const { status, page, limit } = req.validated.query;
      const { items, total } = listAdminFeedbackMock;
      if (status) {
        // A filtered answer counts only the mock items that match.
        res.status(200).json(paginate(items.filter((item) => item.status === status), { page, limit }));
        return;
      }
      res.status(200).json(paginate(items, { page, limit, total }));
    },

    reviewAdminFeedback(req, res) {
      // The decision of the request is reflected; everything else is the example.
      res.status(200).json({ ...reviewAdminFeedbackMock, status: req.validated.body.status });
    },

    getAdminSettings(req, res) {
      res.status(200).json(getAdminSettingsMock);
    },

    updateAdminSettings(req, res) {
      // The accepted values are echoed over the example, as the real update will do.
      res.status(200).json({ ...updateAdminSettingsMock, ...req.validated.body });
    },
  };
}

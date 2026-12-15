// Contract fixtures are used when the real history dependency is not supplied.
import getMessageMock from './mocks/getMessage.json' with { type: 'json' };
import listMessagesMock from './mocks/listMessages.json' with { type: 'json' };
import submitMessageFeedbackMock from './mocks/submitMessageFeedback.json' with { type: 'json' };

/** Handlers keyed by operationId. */
export function createHandlers({ paginate, analyze, history }) {
  return {
    async analyzeMessage(req, res) {
      res.status(200).json(await analyze(req));
    },

    // The filters (label, riskLevel, from, to, q) are validated but not
    // applied to the mock items; only page and limit are reflected.
    async listMessages(req, res) {
      const { page, limit } = req.validated.query;
      if (history) return res.status(200).json(await history.list(req.user.id, req.validated.query));
      const { items, total } = listMessagesMock;
      res.status(200).json(paginate(items, { page, limit, total }));
    },

    async getMessage(req, res) {
      if (history) return res.status(200).json(await history.get(req.user.id, req.validated.params.id));
      res.status(200).json(getMessageMock);
    },

    // The contract documents 201 (first feedback) and 200 (pending feedback
    // updated). Without a database the two cannot be told apart, so the mock
    // always answers as a first feedback, with the 201 example.
    async submitMessageFeedback(req, res) {
      if (history) {
        const { status, body } = await history.submitFeedback(req.user.id, req.validated.params.id, req.validated.body);
        return res.status(status).json(body);
      }
      res.status(201).json(submitMessageFeedbackMock);
    },
  };
}

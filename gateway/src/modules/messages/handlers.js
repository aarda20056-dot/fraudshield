// History and feedback use contract fixtures until K2-09.
import getMessageMock from './mocks/getMessage.json' with { type: 'json' };
import listMessagesMock from './mocks/listMessages.json' with { type: 'json' };
import submitMessageFeedbackMock from './mocks/submitMessageFeedback.json' with { type: 'json' };

/** Handlers keyed by operationId. */
export function createHandlers({ paginate, analyze }) {
  return {
    async analyzeMessage(req, res) {
      res.status(200).json(await analyze(req));
    },

    // The filters (label, riskLevel, from, to, q) are validated but not
    // applied to the mock items; only page and limit are reflected.
    listMessages(req, res) {
      const { page, limit } = req.validated.query;
      const { items, total } = listMessagesMock;
      res.status(200).json(paginate(items, { page, limit, total }));
    },

    getMessage(req, res) {
      res.status(200).json(getMessageMock);
    },

    // The contract documents 201 (first feedback) and 200 (pending feedback
    // updated). Without a database the two cannot be told apart, so the mock
    // always answers as a first feedback, with the 201 example.
    submitMessageFeedback(req, res) {
      res.status(201).json(submitMessageFeedbackMock);
    },
  };
}

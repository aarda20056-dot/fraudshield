// Phase 1 handlers of the complaints module: no database and no SOAP call.
// Each handler answers with a success status and example body of the contract
// (mocks/<operationId>.json). The ownership check, the complaints record, the
// CreateComplaint call and its 409/502/504 outcomes replace these bodies in
// phase 2 without changing the routes.
import createComplaintMock from './mocks/createComplaint.json' with { type: 'json' };
import getComplaintMock from './mocks/getComplaint.json' with { type: 'json' };
import listComplaintsMock from './mocks/listComplaints.json' with { type: 'json' };

/** Handlers keyed by operationId. */
export function createHandlers({ paginate, parsePagination, complaintReader }) {
  return {
    // The contract documents two success responses: 201 for a new complaint
    // and 200 for a retried one. Without a database the two cannot be told
    // apart, so the mock always answers as a new complaint, with the 201
    // example; phase 2 picks the status per case.
    createComplaint(req, res) {
      res.status(201).json(createComplaintMock);
    },

    async listComplaints(req, res) {
      if (complaintReader) return res.status(200).json(await complaintReader.list(req.user.id, parsePagination(req.query)));
      const { items, total } = listComplaintsMock;
      res.status(200).json(paginate(items, { ...parsePagination(req.query), total }));
    },

    async getComplaint(req, res) {
      if (complaintReader) return res.status(200).json(await complaintReader.get(req.user.id, req.validated.params.id));
      res.status(200).json(getComplaintMock);
    },
  };
}

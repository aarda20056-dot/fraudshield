// Contract fixtures are the fallback while the production dependencies are being wired.
import createComplaintMock from './mocks/createComplaint.json' with { type: 'json' };
import getComplaintMock from './mocks/getComplaint.json' with { type: 'json' };
import listComplaintsMock from './mocks/listComplaints.json' with { type: 'json' };

/** Handlers keyed by operationId. */
export function createHandlers({ paginate, parsePagination, complaintReader, complaintWriter }) {
  return {
    async createComplaint(req, res) {
      if (complaintWriter) {
        const { status, body } = await complaintWriter(req);
        return res.status(status).json(body);
      }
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

// Handlers (controller) of the education module. With the `education`
// service (service.js, K4-09) they read the education_contents collection.
// Without it (tests that build the app without MongoDB) each handler answers
// with the contract's success status and example body
// (mocks/<operationId>.json).
import { AppError } from '../../middleware/errorHandler.js';
import getEducationContentMock from './mocks/getEducationContent.json' with { type: 'json' };
import listEducationContentsMock from './mocks/listEducationContents.json' with { type: 'json' };

/** Handlers keyed by operationId. */
export function createHandlers({ paginate, parsePagination, education }) {
  return {
    async listEducationContents(req, res) {
      const pagination = parsePagination(req.query);
      const { category } = req.query;
      if (education) {
        const filter = typeof category === 'string' && category !== '' ? category : undefined;
        res.status(200).json(await education.list({ ...pagination, category: filter }));
        return;
      }
      const { items, total } = listEducationContentsMock;
      if (typeof category === 'string' && category !== '') {
        // A filtered answer counts only the mock items that match.
        res.status(200).json(paginate(items.filter((item) => item.categorySlug === category), pagination));
        return;
      }
      // Unfiltered, the envelope is the contract example: its total (8) is
      // larger than the single item the example carries.
      res.status(200).json(paginate(items, { ...pagination, total }));
    },

    async getEducationContent(req, res) {
      if (education) {
        res.status(200).json(await education.get(req.params.slug));
        return;
      }
      if (req.params.slug !== getEducationContentMock.slug) {
        throw new AppError(404, 'NOT_FOUND', 'Kayıt bulunamadı.');
      }
      res.status(200).json(getEducationContentMock);
    },
  };
}

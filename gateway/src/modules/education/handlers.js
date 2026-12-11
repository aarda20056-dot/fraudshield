// Phase 1 handlers of the education module: no database. Each handler answers
// with the contract's success status and example body
// (mocks/<operationId>.json). Reading the education_contents collection
// replaces these bodies later without changing the routes.
import { AppError } from '../../middleware/errorHandler.js';
import getEducationContentMock from './mocks/getEducationContent.json' with { type: 'json' };
import listEducationContentsMock from './mocks/listEducationContents.json' with { type: 'json' };

/** Handlers keyed by operationId. */
export function createHandlers({ paginate, parsePagination }) {
  return {
    listEducationContents(req, res) {
      const pagination = parsePagination(req.query);
      const { category } = req.query;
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

    getEducationContent(req, res) {
      if (req.params.slug !== getEducationContentMock.slug) {
        throw new AppError(404, 'NOT_FOUND', 'Kayıt bulunamadı.');
      }
      res.status(200).json(getEducationContentMock);
    },
  };
}

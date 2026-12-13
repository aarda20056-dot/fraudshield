// Service of the education module (K4-09): reads the education_contents
// collection. Only published contents (publishedAt set) are served; a draft
// is a 404 like a slug that does not exist. Newest first.
import { notFound, serviceUnavailable } from '../../lib/errors.js';

const PUBLISHED = { publishedAt: { $type: 'date' } };
const SUMMARY = { _id: 0, slug: 1, title: 1, summary: 1, categorySlug: 1, tags: 1, publishedAt: 1 };
const FULL = { ...SUMMARY, body: 1, updatedAt: 1 };
const MAX_TIME_MS = 2_000;

/** @param {import('mongodb').Db | undefined} db  without a database every call answers 503 */
export function createEducationService(db) {
  const contents = () => {
    if (!db) throw serviceUnavailable();
    return db.collection('education_contents');
  };

  return {
    /** { items, page, limit, total }; the list never carries `body`. */
    async list({ page, limit, category }) {
      const filter = { ...PUBLISHED, ...(category && { categorySlug: category }) };
      const collection = contents();
      const [items, total] = await Promise.all([
        collection
          .find(filter, { projection: SUMMARY, maxTimeMS: MAX_TIME_MS })
          .sort({ publishedAt: -1, slug: 1 })
          .skip((page - 1) * limit)
          .limit(limit)
          .toArray(),
        collection.countDocuments(filter, { maxTimeMS: MAX_TIME_MS }),
      ]);
      return { items, page, limit, total };
    },

    async get(slug) {
      const doc = await contents().findOne({ slug, ...PUBLISHED }, { projection: FULL, maxTimeMS: MAX_TIME_MS });
      if (!doc) throw notFound();
      return doc;
    },
  };
}

// institution_complaints koleksiyonuna erişen tek yer (resmî mongodb sürücüsü). Kurum dış bir
// sistem olarak ele alınır; servis packages/db-models paketini kullanmaz (decisions.md §13.7, #95).
//
// Belge (docs/nosql/samples/collections/institution_complaints.json):
//   { complaintNo, clientReferenceNo, reportedNumber, messageText, category, reporterId,
//     status: RECEIVED | IN_REVIEW | RESOLVED | REJECTED, receivedAt: Date, updatedAt: Date }

export const DUPLICATE_KEY = 11000;

/** Yinelenen anahtar hatasında hangi alanın çakıştığını döner (yoksa null). */
export function duplicateKeyField(err) {
  if (err?.code !== DUPLICATE_KEY) return null;
  const fromPattern = err.keyPattern && Object.keys(err.keyPattern)[0];
  if (fromPattern) return fromPattern;
  // Eski sunucular keyPattern vermez; ileti "index: complaintNo_1 dup key" biçimindedir.
  const match = /index: (\w+?)_1 dup key/.exec(err.message ?? '');
  return match ? match[1] : null;
}

/** @param {import('mongodb').Collection} collection */
export function createComplaintRepository(collection) {
  const projection = { _id: 0 };

  return {
    /** Belgeyi ekler; benzersiz indeks çakışmasında MongoDB hatası (code 11000) fırlar. */
    async insert(doc) {
      await collection.insertOne({ ...doc });
    },

    findByComplaintNo(complaintNo) {
      return collection.findOne({ complaintNo }, { projection });
    },

    findByClientReferenceNo(clientReferenceNo) {
      return collection.findOne({ clientReferenceNo }, { projection });
    },

    /**
     * `cutoff` anından önce güncellenmiş kayıtları bir adım ilerletir. Önce IN_REVIEW → RESOLVED,
     * sonra RECEIVED → IN_REVIEW çalışır; yeni updatedAt cutoff'tan sonra olduğu için aynı kayıt
     * bir turda iki adım atlamaz.
     * @returns {Promise<{toInReview: number, toResolved: number}>}
     */
    async advanceDue(cutoff, now) {
      const resolved = await collection.updateMany(
        { status: 'IN_REVIEW', updatedAt: { $lte: cutoff } },
        { $set: { status: 'RESOLVED', updatedAt: now } },
      );
      const inReview = await collection.updateMany(
        { status: 'RECEIVED', updatedAt: { $lte: cutoff } },
        { $set: { status: 'IN_REVIEW', updatedAt: now } },
      );
      return { toInReview: inReview.modifiedCount, toResolved: resolved.modifiedCount };
    },

    /**
     * Durumu yalnızca kayıt hâlâ `from` durumundaysa değiştirir (araya zamanlayıcı girerse
     * üzerine yazmaz). Güncellenen belgeyi ya da null döner.
     */
    setStatus(complaintNo, from, to, now) {
      return collection.findOneAndUpdate(
        { complaintNo, status: from },
        { $set: { status: to, updatedAt: now } },
        { projection, returnDocument: 'after' },
      );
    },
  };
}

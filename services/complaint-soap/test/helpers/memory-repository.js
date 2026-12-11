// Birim testleri için bellekte çalışan depo. Gerçek depoyla (src/repository.js) aynı arayüzü
// sunar ve iki benzersiz indeksi MongoDB'nin hata biçimiyle (code 11000, keyPattern) taklit eder.
// Gerçek MongoDB davranışı test/mongo.integration.test.js içinde ayrıca denenir.

function duplicateKeyError(field, value) {
  const err = new Error(`E11000 duplicate key error collection: fraudshield.institution_complaints index: ${field}_1 dup key: { ${field}: "${value}" }`);
  err.code = 11000;
  err.keyPattern = { [field]: 1 };
  return err;
}

export function createMemoryRepository() {
  const docs = [];
  const clone = (d) => (d ? structuredClone(d) : null);

  return {
    docs,

    async insert(doc) {
      await Promise.resolve(); // gerçek sürücü gibi asenkron
      for (const field of ['complaintNo', 'clientReferenceNo']) {
        if (docs.some((d) => d[field] === doc[field])) throw duplicateKeyError(field, doc[field]);
      }
      docs.push(clone(doc));
    },

    async findByComplaintNo(complaintNo) {
      return clone(docs.find((d) => d.complaintNo === complaintNo));
    },

    async findByClientReferenceNo(clientReferenceNo) {
      return clone(docs.find((d) => d.clientReferenceNo === clientReferenceNo));
    },

    async advanceDue(cutoff, now) {
      let toResolved = 0;
      let toInReview = 0;
      for (const d of docs) {
        if (d.status === 'IN_REVIEW' && d.updatedAt <= cutoff) {
          Object.assign(d, { status: 'RESOLVED', updatedAt: now });
          toResolved += 1;
        }
      }
      for (const d of docs) {
        if (d.status === 'RECEIVED' && d.updatedAt <= cutoff) {
          Object.assign(d, { status: 'IN_REVIEW', updatedAt: now });
          toInReview += 1;
        }
      }
      return { toInReview, toResolved };
    },

    async setStatus(complaintNo, from, to, now) {
      const d = docs.find((x) => x.complaintNo === complaintNo && x.status === from);
      if (!d) return null;
      Object.assign(d, { status: to, updatedAt: now });
      return clone(d);
    },
  };
}

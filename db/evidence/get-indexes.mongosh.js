// K4-10: indeks listeleri (db.<koleksiyon>.getIndexes()). db/evidence/10-performance.sh çalıştırır.
'use strict';

const target = db.getSiblingDB('fraudshield');
for (const coll of ['messages', 'notifications', 'analysis_results', 'complaints', 'institution_complaints', 'user_feedback', 'model_versions', 'blacklisted_domains']) {
  print(`## db.${coll}.getIndexes()`);
  printjson(target.getCollection(coll).getIndexes());
}

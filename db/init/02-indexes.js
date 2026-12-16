// K4-10: performans indeksleri (#46). Ölçümler: docs/nosql/performance.md,
// kanıtlar: docs/evidence/mongo/10-performance/ (bash db/evidence/10-performance.sh).
//
// Bu betik iki yoldan çalışır:
//  1) mongo:7.0 entrypoint'i, veri klasörü boşken BİR KEZ (00-users.js ve 01-collections.js'ten sonra).
//  2) Var olan bir veritabanında elle: bash db/evidence/10-performance.sh (önce bunu uygular).
//     createIndex aynı tanımla tekrar çağrılınca bir şey yapmaz; betik tekrar çalıştırılabilir.
//
// 01-collections.js'teki indeksler upsert'lerin ve servislerin doğruluk için dayandığı indekslerdir
// (benzersiz, TTL, servislerin kendi createIndexes'iyle aynı ada sahip olanlar). Buradakiler yalnız hız
// içindir: silinse veri bozulmaz, sorgu yavaşlar. Tek istisna model_versions'taki benzersiz + partial
// indekstir; o, "aynı anda tek aktif model" kuralını da korur.
//
// Kurallar (tuzaklar):
//  - Bileşik indekste ESR: önce eşitlik (Equality), sonra sıralama (Sort), en son aralık (Range) alanları.
//    Aralık alanı sıralamadan önce gelirse sunucu sonucu bellekte sıralar (SORT aşaması).
//  - Koleksiyon başına tek text indeks olabilir.
//  - Her indeks her insert'te bir anahtar daha yazar; ölçümü olmayan indeks eklenmez.

const DB_NAME = globalThis.FS_TARGET_DB || process.env.FS_DB_NAME || 'fraudshield';

// [anahtarlar, seçenekler]. Her indeksin adı açıkça verilir: ölçüm betiği hideIndex/unhideIndex'i adla yapar.
const PERFORMANCE_INDEXES = {
  messages: [
    // ESR örneği (#46): find({userId, 'analysis.label': 'fraud', 'analysis.riskScore': {$gte: 70}})
    //   .sort({createdAt: -1}). Eşitlik (userId, label) → sıralama (createdAt) → aralık (riskScore).
    [{ userId: 1, 'analysis.label': 1, createdAt: -1, 'analysis.riskScore': 1 }, { name: 'userId_label_createdAt_riskScore_esr' }],
    // GET /family-alerts (#154, Erdem'in kararı): korunan üye başına {userId, riskLevel: 'high',
    // createdAt: {$gt: katılma}} ve createdAt'e göre yeni → eski. $or'un her kolu bu indeksi kullanır.
    [{ userId: 1, 'analysis.riskLevel': 1, createdAt: -1 }, { name: 'userId_riskLevel_createdAt' }],
    // GET /messages (#167 incelemesi): kullanıcının geçmişi, {createdAt: -1, _id: -1} sırasıyla sayfalanır.
    // _id sıralamadaki eşitlik bozucudur; indekste olunca SORT olmaz, sayfa kadar belge okunur.
    [{ userId: 1, createdAt: -1, _id: -1 }, { name: 'userId_createdAt_id' }],
    // Stats malicious-domains: {createdAt aralığı, 'links.verdict': 'malicious'}. links bir dizi olduğu için
    // indeks multikey'dir; eşitlik alanı (verdict) önde, aralık (createdAt) arkada.
    [{ 'links.verdict': 1, createdAt: -1 }, { name: 'links.verdict_createdAt' }],
    // Mesaj metninde arama. Koleksiyon başına tek text indeks olabilir. 'turkish' MongoDB'nin desteklediği
    // dillerdendir: kök bulma (stemming) ve Türkçe durak kelimeleri ("ve", "bir", "bu") uygulanır.
    // Belgede 'language' alanı yok; language_override varsayılanı bu yüzden bir şeyi değiştirmez.
    [{ text: 'text' }, { name: 'text_tr', default_language: 'turkish' }],
  ],
  // GET /notifications (#154): {userId, channel: 'in_app'} süz, createdAt'e göre yeni → eski, sayfala.
  notifications: [[{ userId: 1, channel: 1, createdAt: -1 }, { name: 'userId_channel_createdAt' }]],
  // Analiz isteğinin son adımı results.updateOne({messageId, userId}) (gateway messages/analysis.js).
  // İndeks yokken her analiz 50.000 belgelik COLLSCAN yapıyordu. Her mesajın tek analiz sonucu vardır:
  // benzersizdir (seed'de tekrar yok, ölçüm betiği bunu da sayar).
  analysis_results: [[{ messageId: 1 }, { name: 'messageId_1', unique: true }]],
  // Stats top-reported-numbers: {createdAt aralığı, reportedNumber: {$type: 'string'}}. reportedNumber
  // indekste olduğu için tip süzgeci belge okunmadan anahtar üzerinde uygulanır.
  complaints: [[{ createdAt: 1, reportedNumber: 1 }, { name: 'createdAt_reportedNumber' }]],
  // complaint-soap advanceDue: her 60 sn'de iki updateMany({status, updatedAt: {$lte: kesim}}). Kurum kaydı
  // hiç silinmez; indeks yokken boş turlar bile koleksiyonun tamamını iki kez tarıyordu.
  institution_complaints: [[{ status: 1, updatedAt: 1 }, { name: 'status_updatedAt' }]],
  // Yönetici geri bildirim kuyruğu (K4-09, GET /admin/feedback?status=pending): {status} süz,
  // {createdAt: 1, _id: 1} sırala, sayfala. _id sıralamadaki eşitlik bozucudur; indekste olunca SORT olmaz.
  user_feedback: [[{ status: 1, createdAt: 1, _id: 1 }, { name: 'status_createdAt_id' }]],
  // Aktif model sorgusu (gateway classifierCatalog: findOne({isActive: true})). Benzersiz + partial:
  // yalnız isActive: true olan belgeler indekse girer, bu yüzden en fazla bir aktif model olabilir;
  // pasif sürümler sınırsızdır. Kişi 1 yeni modeli etkinleştirirken önce eskisini pasif yapmalıdır.
  model_versions: [
    [{ isActive: 1 }, { name: 'isActive_1_single_active', unique: true, partialFilterExpression: { isActive: true } }],
  ],
};

function apply(target) {
  print(`# 02-indexes.js → ${DB_NAME}`);
  for (const [name, list] of Object.entries(PERFORMANCE_INDEXES)) {
    for (const [keys, options] of list) {
      target.getCollection(name).createIndex(keys, options);
      print(`${name.padEnd(18)} ${options.name}`);
    }
  }
  const total = Object.values(PERFORMANCE_INDEXES).reduce((n, list) => n + list.length, 0);
  print(`toplam: ${total} performans indeksi`);
}

// Node'dan require edilince `db` yoktur: yalnız tanımlar dışa verilir (01-collections.js ile aynı yol).
if (typeof db === 'undefined') {
  module.exports = { DB_NAME, PERFORMANCE_INDEXES };
} else {
  apply(db.getSiblingDB(DB_NAME));
}

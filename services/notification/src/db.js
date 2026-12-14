// MongoDB bağlantısı. Veritabanı adı bağlantı adresinden gelir (…/fraudshield?authSource=fraudshield).
// Koleksiyonlar, doğrulayıcılar ve indeksler Kişi 4'ün db/init betiklerindedir; servis yalnızca
// yeniden deneme turunun ihtiyaç duyduğu indeksi kendisi ister (aşağıda).
import { MongoClient } from 'mongodb';

export const COLLECTIONS = {
  notifications: 'notifications',
  templates: 'notification_templates',
  users: 'users',
  familyGroups: 'family_groups',
};

// {dedupeKey: 1} benzersiz indeksi init betiğindedir; upsert'ün eşzamanlı isteklerde tek kayıt
// bırakması ona dayanır. Aynı tanım burada da istenir: betik çalışmış veritabanında bir şey
// değiştirmez, çalışmamış geliştirme veritabanında da tekrar koruması yine sağlanır.
// {nextAttemptAt: 1} kısmi indeksi mongo-design.md §6'da tanımlı ama init betiğinde yok
// (Kişi 4'e bildirildi); yeniden deneme turunun sorgusu bunu kullanır.
const NOTIFICATION_INDEXES = [
  { key: { dedupeKey: 1 }, name: 'dedupeKey_1', unique: true },
  {
    key: { nextAttemptAt: 1 },
    name: 'nextAttemptAt_1_queued',
    partialFilterExpression: { status: 'queued' },
  },
];

/**
 * @param {string} uri
 * @returns {Promise<{client: MongoClient, db: import('mongodb').Db}>}
 */
export async function connectDatabase(uri) {
  if (!uri) throw new Error('MONGO_URI tanımlı değil (.env içindeki MONGO_URI_NOTIFICATION).');
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000, appName: 'notification' });
  await client.connect();
  const db = client.db();
  await db.collection(COLLECTIONS.notifications).createIndexes(NOTIFICATION_INDEXES);
  return { client, db };
}

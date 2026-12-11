// MongoDB bağlantısı. Veritabanı adı bağlantı adresinden gelir (…/fraudshield?authSource=fraudshield).
import { MongoClient } from 'mongodb';

export const COLLECTION = 'institution_complaints';

// Kişi 4'ün db/init/01-collections.js betiğindeki indekslerle aynı tanım. Betik çalışmış
// bir veritabanında createIndexes bir şey değiştirmez; çalışmamış bir geliştirme ortamında
// ise tekrar kontrolünün dayandığı benzersizlik yine de sağlanmış olur.
const INDEXES = [
  { key: { complaintNo: 1 }, name: 'complaintNo_1', unique: true },
  { key: { clientReferenceNo: 1 }, name: 'clientReferenceNo_1', unique: true },
];

/**
 * @param {string} uri
 * @returns {Promise<{client: MongoClient, collection: import('mongodb').Collection}>}
 */
export async function connectDatabase(uri) {
  if (!uri) throw new Error('MONGO_URI tanımlı değil (.env içindeki MONGO_URI_COMPLAINT_SOAP).');
  const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000, appName: 'complaint-soap' });
  await client.connect();
  const collection = client.db().collection(COLLECTION);
  await collection.createIndexes(INDEXES);
  return { client, collection };
}

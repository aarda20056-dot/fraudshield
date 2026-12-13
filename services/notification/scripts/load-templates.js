// 6 bildirim şablonunu (templates/notification-templates.json) notification_templates
// koleksiyonuna yükler. Asıl yükleyici Kişi 4'ün seed betiğidir (K4-05) ve aynı dosyayı okur;
// bu betik seed gelene kadar ve geliştirmede şablonları tek komutla kurmak içindir.
//
//   docker compose exec -e MONGO_URI='mongodb://admin:<parola>@mongo:27017/fraudshield?authSource=admin' \
//     notification node scripts/load-templates.js            # yalnız eksikleri ekler (--force: dosyadakiyle değiştirir)
//
// Admin bağlantı dizesi gerekir: notification_rw (fs_notification rolü, #139) şablonlara yazamaz.
//
// Varsayılan kip mongosh ile değiştirilmiş bir metnin üzerine yazmaz.
import { readFileSync } from 'node:fs';
import { MongoClient } from 'mongodb';
import { COLLECTIONS } from '../src/db.js';

const file = new URL('../templates/notification-templates.json', import.meta.url);
const force = process.argv.includes('--force');
const uri = process.env.MONGO_URI;
if (!uri) {
  console.error('MONGO_URI tanımlı değil.');
  process.exit(2);
}

const templates = JSON.parse(readFileSync(file, 'utf8'));
const client = new MongoClient(uri, { serverSelectionTimeoutMS: 5000, appName: 'notification-load-templates' });
try {
  await client.connect();
  const collection = client.db().collection(COLLECTIONS.templates);
  for (const { eventType, channel, ...fields } of templates) {
    const doc = { ...fields, updatedAt: new Date() };
    const update = force ? { $set: doc } : { $setOnInsert: doc };
    const result = await collection.updateOne({ eventType, channel }, update, { upsert: true });
    let state = 'zaten var, dokunulmadı';
    if (result.upsertedCount) state = 'eklendi';
    else if (result.modifiedCount) state = 'güncellendi';
    console.log(`${eventType} / ${channel}: ${state}`);
  }
} finally {
  await client.close();
}

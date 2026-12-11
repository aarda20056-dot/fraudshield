// Gerçek MongoDB'ye karşı entegrasyon testleri. TEST_MONGO_URI yoksa atlanır.
// Adresteki veritabanı test başında ve sonunda boşaltılır: fraudshield'i VERMEYİN.
//
//   TEST_MONGO_URI="mongodb://admin:<parola>@localhost:27017/fraudshield_k3_test?authSource=admin" npm run test:integration
//
// Kişi 4'ün doğrulayıcısı (db/init/01-collections.js) aynı veritabanına kurulmuşsa yazılan
// belgelerin ondan geçtiği de denenir; kurulmamışsa o kontrol yalnızca uyarı yazar.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import pino from 'pino';
import { connectDatabase, COLLECTION } from '../src/db.js';
import { createComplaintRepository } from '../src/repository.js';
import { createComplaintService } from '../src/service.js';
import { advanceDueComplaints } from '../src/scheduler.js';

const uri = process.env.TEST_MONGO_URI;
const skip = !uri && 'TEST_MONGO_URI tanımlı değil';
const run = promisify(execFile);
const scriptPath = fileURLToPath(new URL('../scripts/advance-status.js', import.meta.url));

let db;
let repository;
let service;
let validatorInstalled = false;

const complaint = (n) => ({
  clientReferenceNo: n.toString(16).padStart(24, '0'),
  reportedNumber: '+905550000123',
  messageText: 'Hesabınız askıya alındı, şifrenizi giriniz.',
  category: 'credential-request',
  reporterId: '6650a0000000000000000001',
});

before(async () => {
  if (skip) return;
  assert.doesNotMatch(new URL(uri).pathname, /^\/fraudshield$/, 'testler asıl veritabanında çalıştırılmaz');
  db = await connectDatabase(uri);
  await db.collection.deleteMany({});
  const info = await db.client.db().listCollections({ name: COLLECTION }).next();
  validatorInstalled = Boolean(info?.options?.validator);
  repository = createComplaintRepository(db.collection);
  service = createComplaintService({ logger: pino({ level: 'silent' }), repository }).ComplaintService.ComplaintPort;
});

after(async () => {
  if (skip) return;
  await db.collection.deleteMany({});
  await db.client.close();
});

test('complaintNo ve clientReferenceNo benzersiz indeksleri var', { skip }, async () => {
  const indexes = await db.collection.indexes();
  for (const field of ['complaintNo', 'clientReferenceNo']) {
    const index = indexes.find((i) => Object.keys(i.key).join() === field);
    assert.ok(index?.unique, `${field} benzersiz indeksi yok`);
  }
});

test('aynı referansla eşzamanlı 10 istek tek belge ve tek numara üretir', { skip }, async () => {
  const results = await Promise.all(Array.from({ length: 10 }, () => service.CreateComplaint(complaint(1))));
  assert.equal(new Set(results.map((r) => r.complaintNo)).size, 1);
  assert.equal(await db.collection.countDocuments({ clientReferenceNo: complaint(1).clientReferenceNo }), 1);
});

test("yazılan belge Kişi 4'ün $jsonSchema doğrulayıcısından geçer", { skip }, async (t) => {
  if (!validatorInstalled) {
    t.diagnostic('doğrulayıcı bu veritabanında kurulu değil; yalnızca alan tipleri denetlendi');
  }
  const created = await service.CreateComplaint(complaint(2));
  const doc = await db.collection.findOne({ complaintNo: created.complaintNo });
  assert.ok(doc.receivedAt instanceof Date && doc.updatedAt instanceof Date);
  assert.equal(doc.status, 'RECEIVED');
  if (validatorInstalled) {
    // Doğrulayıcı açıkken insert zaten reddederdi; geçersiz bir belgenin reddedildiğini de görelim.
    await assert.rejects(db.collection.insertOne({ ...doc, _id: undefined, complaintNo: 'CMP-2026-BADBAD00', clientReferenceNo: 'f'.repeat(24), status: 'received' }), /Document failed validation/);
  }
});

test('zamanlayıcı turu gerçek veritabanında ilerletir', { skip }, async () => {
  const created = await service.CreateComplaint(complaint(3));
  const later = new Date(Date.now() + 61_000);
  await advanceDueComplaints({ repository, stepSeconds: 60, now: later });
  assert.equal((await repository.findByComplaintNo(created.complaintNo)).status, 'IN_REVIEW');
  const status = await service.GetComplaintStatus({ complaintNo: created.complaintNo });
  assert.equal(status.status, 'IN_REVIEW');
});

test('advance-status betiği REJECTED verir, son durumdan sonra değiştirmez', { skip }, async () => {
  const created = await service.CreateComplaint(complaint(4));
  const env = { ...process.env, MONGO_URI: uri };
  const { stdout } = await run(process.execPath, [scriptPath, created.complaintNo, 'rejected'], { env });
  assert.match(stdout, new RegExp(`${created.complaintNo}: RECEIVED → REJECTED`));
  assert.equal((await repository.findByComplaintNo(created.complaintNo)).status, 'REJECTED');

  await assert.rejects(run(process.execPath, [scriptPath, created.complaintNo], { env }), (err) => {
    assert.equal(err.code, 1);
    assert.match(err.stderr, /REJECTED son durumdur/);
    return true;
  });
  await assert.rejects(run(process.execPath, [scriptPath, 'CMP-2026-NOTFOUND'], { env }), /İhbar bulunamadı/);
});

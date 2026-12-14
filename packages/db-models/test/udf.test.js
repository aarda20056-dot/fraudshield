// K4-07: db/evidence/udf.js'teki $accumulator gövdeleri (topTerms*). İlk bölüm gövdeleri Node'da doğrudan
// çalıştırır; ikinci bölüm TEST_MONGO_URI verilirse aynı gövdeleri sunucuda $accumulator olarak çalıştırır.
// Odak #146 incelemesi: 'constructor' ve '__proto__' gibi Object.prototype adlarıyla çakışan terimler.
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const { mongoose } = require('../index.js');

const UDF_FILE = path.join(__dirname, '..', '..', '..', 'db', 'evidence', 'udf.js');

// udf.js bir mongosh betiğidir; yüklenince fraudshieldUdf global'ini tanımlar. Burada yalnız o global
// alınır (db hiç kullanılmaz). Çalışan kod bu depodaki udf.js'tir, dış girdi yoktur.
function loadUdf() {
  const context = vm.createContext({ print: () => {}, db: undefined });
  vm.runInContext(fs.readFileSync(UDF_FILE, 'utf8'), context, { filename: UDF_FILE }); // NOSONAR
  return context.fraudshieldUdf;
}

const U = loadUdf();

// vm bağlamındaki nesnelerin prototipi bu bağlamınkinden farklıdır; deepEqual için sonuçlar
// düz JSON'a çevrilir (gövdelerin döndürdüğü değerler zaten JSON/BSON'a uygun).
const plain = (value) => JSON.parse(JSON.stringify(value));

/** Terimleri tek parçada biriktirip sonucu döndürür. */
function accumulate(terms) {
  return terms.reduce((state, term) => U.topTermsAccumulate(state, term), U.topTermsInit());
}

/** Sunucuda durum accumulate ile merge arasında BSON'a yazılır; JSON gidiş-dönüşü bunun yerine geçer. */
const roundTrip = (state) => JSON.parse(JSON.stringify(state));

const PROTO_TERMS = ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'valueOf'];

test('topTerms: Object.prototype adlarıyla çakışan terimler doğru sayılır (#146)', () => {
  const result = plain(U.topTermsFinalize(accumulate(['constructor', 'Constructor', '__proto__', '__proto__', '__proto__', 'toString', 'hasOwnProperty', 'valueOf', 'ok'])));
  assert.deepEqual(result, [
    { term: '__proto__', count: 3 },
    { term: 'constructor', count: 2 },
    { term: 'hasownproperty', count: 1 },
    { term: 'ok', count: 1 },
    { term: 'tostring', count: 1 },
    { term: 'valueof', count: 1 },
  ]);
  for (const { count } of result) assert.equal(typeof count, 'number');
});

test('topTerms: merge, parçalar BSON gidiş-dönüşünden geçince de aynı sonucu verir (#146)', () => {
  const all = [...PROTO_TERMS, ...PROTO_TERMS, 'constructor', 'İade', 'IBAN', 'iban'];
  const whole = plain(U.topTermsFinalize(accumulate(all)));
  // Üç parçaya bölünür, her parça ayrı biriktirilir, sonra iki farklı sırayla birleştirilir.
  const parts = [all.slice(0, 4), all.slice(4, 9), all.slice(9)].map((p) => roundTrip(accumulate(p)));
  const leftToRight = U.topTermsMerge(U.topTermsMerge(roundTrip(parts[0]), parts[1]), parts[2]);
  const rightToLeft = U.topTermsMerge(U.topTermsMerge(roundTrip(parts[2]), parts[1]), parts[0]);
  assert.deepEqual(plain(U.topTermsFinalize(roundTrip(leftToRight))), whole);
  assert.deepEqual(plain(U.topTermsFinalize(roundTrip(rightToLeft))), whole);
  assert.deepEqual(whole.find((x) => x.term === 'constructor'), { term: 'constructor', count: 3 });
  assert.deepEqual(whole.find((x) => x.term === '__proto__'), { term: '__proto__', count: 2 });
  // Türkçe büyük harf eşlemesi değişmedi: 'IBAN' → 'ıban', 'iban' ayrı; 'İade' → 'iade'.
  assert.deepEqual(whole.filter((x) => ['ıban', 'iban', 'iade'].includes(x.term)).map((x) => x.term).sort(), ['iade', 'iban', 'ıban']);
});

test('topTerms: boş, yalnız boşluk ve metin olmayan terimler sayılmaz', () => {
  assert.deepEqual(plain(U.topTermsFinalize(accumulate(['', '   ', null, undefined, 42, {}]))), []);
});

const URI = process.env.TEST_MONGO_URI;

test('topTerms sunucuda $accumulator olarak: constructor ve __proto__ doğru sayılır (#146)', { skip: !URI && 'TEST_MONGO_URI yok' }, async (t) => {
  const conn = await mongoose.createConnection(URI, { dbName: `fs_udf_test_${crypto.randomBytes(4).toString('hex')}` }).asPromise();
  t.after(async () => {
    await conn.db.dropDatabase();
    await conn.close();
  });
  const terms = [...PROTO_TERMS, 'constructor', '__proto__', '__proto__', 'IBAN', 'İade'];
  await conn.db.collection('terms').insertMany(terms.map((term, i) => ({ category: i % 2 ? 'a' : 'b', term })));
  const [all] = await conn.db.collection('terms').aggregate([
    { $group: { _id: null, top: plain(U.topTermsAccumulator('$term')) } },
  ]).toArray();
  assert.deepEqual(all.top, plain(U.topTermsFinalize(accumulate(terms))));
  assert.deepEqual(all.top.slice(0, 2), [{ term: '__proto__', count: 3 }, { term: 'constructor', count: 2 }]);
});

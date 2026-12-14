// K4-07: kullanıcı tanımlı fonksiyonların seed veride kanıtı.
//   mongosh <admin URI> --file db/evidence/udf-demo.mongosh.js        (ortam: REPO_DIR, varsayılan /repo)
// 1) $function riskLevel ↔ saklanan riskLevel (0 uyumsuzluk), 2) $function maskPhone ile ilk 10 numara,
// 3) $accumulator ile kategori başına ilk 10 terim, 4) kabuk yardımcıları. Uyumsuzlukta hata koduyla biter.
'use strict';

const REPO = process.env.REPO_DIR || '/repo';
load(`${REPO}/db/evidence/udf.js`);
const U = fraudshieldUdf;
const d = db.getSiblingDB('fraudshield');
let failures = 0;
const check = (ok, label) => { if (!ok) failures += 1; print(`  ${ok ? 'TAMAM' : 'HATA '}  ${label}`); };

print(`# K4-07 kullanıcı tanımlı fonksiyonlar · MongoDB ${db.version()} · javascriptEnabled varsayılan (açık)`);

// 0) Sunucu JS motorunda Türkçe küçük harf
const tr = d.aggregate([
  { $documents: [{ s: 'İSTANBUL IŞIK' }] },
  {
    $project: {
      _id: 0,
      toLocaleLowerCase_tr: { $function: { body: 'function (s) { return s.toLocaleLowerCase("tr"); }', args: ['$s'], lang: 'js' } },
      acikEsleme: { $function: { body: 'function (s) { return s.replace(/İ/g, "i").replace(/I/g, "ı").toLowerCase(); }', args: ['$s'], lang: 'js' } },
    },
  },
]).toArray()[0];
print('\n## 0) Sunucuda Türkçe küçük harf (beklenen: "istanbul ışık")');
printjson(tr);
check(tr.acikEsleme === 'istanbul ışık', 'açık İ/I eşlemesi doğru; toLocaleLowerCase("tr") ' + (tr.toLocaleLowerCase_tr === 'istanbul ışık' ? 'de doğru' : 'yerel ayarı uygulamıyor'));

// 1) $function riskLevel
const t = U.thresholds(d);
print(`\n## 1) $function riskLevel · eşikler settings'ten: medium=${t.medium}, high=${t.high}`);
const fn = U.riskLevelExpr('$riskScore', t.medium, t.high);
const cmp = d.analysis_results.aggregate([
  { $project: { _id: 0, stored: '$riskLevel', computed: fn } },
  { $group: { _id: { stored: '$stored', computed: '$computed' }, n: { $sum: 1 } } },
  { $sort: { '_id.stored': 1, '_id.computed': 1 } },
]).toArray();
cmp.forEach((r) => print(`  saklanan=${r._id.stored.padEnd(6)} $function=${String(r._id.computed).padEnd(6)} ${r.n}`));
const total = cmp.reduce((n, r) => n + r.n, 0);
const mismatch = cmp.filter((r) => r._id.stored !== r._id.computed).reduce((n, r) => n + r.n, 0);
check(total === d.analysis_results.countDocuments() && mismatch === 0, `${total} belgede uyumsuz: ${mismatch}`);

print('  elle doğrulama için 10 örnek (sınır değerleri dahil):');
const samples = [];
for (const score of [0, t.medium - 1, t.medium, t.high - 1, t.high, 100]) {
  const doc = d.analysis_results.findOne({ riskScore: score }, { riskScore: 1, riskLevel: 1 });
  if (doc) samples.push(doc._id);
}
d.analysis_results.aggregate([{ $sample: { size: 10 - samples.length } }, { $project: { _id: 1 } }]).forEach((x) => samples.push(x._id));
d.analysis_results.aggregate([
  { $match: { _id: { $in: samples } } },
  { $project: { _id: 0, riskScore: 1, stored: '$riskLevel', fn } },
  { $sort: { riskScore: 1 } },
]).forEach((r) => {
  const expected = U.riskLevel(r.riskScore, t.medium, t.high); // aynı gövde istemcide
  check(r.fn === r.stored && r.fn === expected, `riskScore=${String(r.riskScore).padStart(3)} → ${r.fn} (saklanan ${r.stored})`);
});

// 2) $function maskPhone: en çok ihbar edilen 10 numara
print('\n## 2) $function maskPhone · reported_numbers, reportCount\'a göre ilk 10');
const top = d.reported_numbers.aggregate([
  { $sort: { reportCount: -1, number: 1 } },
  { $limit: 10 },
  { $project: { _id: 0, number: 1, maskedNumber: U.maskPhoneExpr('$number'), reportCount: 1, lastReportedAt: 1 } },
]).toArray();
top.forEach((r, i) => {
  // Elle doğrulama: ilk 3 karakter, 4. karakter ve son iki hane açık, gerisi yıldız.
  const ok = r.maskedNumber === `${r.number.slice(0, 3)} ${r.number[3]}** *** ** ${r.number.slice(-2)}`;
  check(ok, `${String(i + 1).padStart(2)}. ${r.number} → ${r.maskedNumber}  reportCount=${r.reportCount}`);
});
// K4-06'daki yerleşik maske ($concat + $substrCP) ile aynı sonuç mu?
const builtinMask = d.reported_numbers.aggregate([
  { $project: { _id: 0, a: U.maskPhoneExpr('$number'), b: { $concat: [{ $substrCP: ['$number', 0, 3] }, ' ', { $substrCP: ['$number', 3, 1] }, '** *** ** ', { $substrCP: ['$number', { $subtract: [{ $strLenCP: '$number' }, 2] }, 2] }] } } },
  { $match: { $expr: { $ne: ['$a', '$b'] } } },
  { $count: 'n' },
]).toArray();
check(builtinMask.length === 0, `${d.reported_numbers.countDocuments()} numarada $function maskesi yerleşik maskeyle aynı`);

// 3) $accumulator: kategori başına en sık 10 tetikleyici terim (fraud analizleri)
print('\n## 3) $accumulator · fraud analizlerinde kategori başına en sık 10 terim (init → accumulate → merge → finalize)');
const terms = d.analysis_results.aggregate([
  { $match: { label: 'fraud' } },
  { $unwind: '$triggers' },
  { $group: { _id: '$triggers.category', analyses: { $addToSet: '$_id' }, top: U.topTermsAccumulator('$triggers.term') } },
  { $project: { _id: 0, category: '$_id', analyses: { $size: '$analyses' }, top: 1 } },
  { $sort: { analyses: -1 } },
], { allowDiskUse: true }).toArray();
terms.forEach((c) => {
  print(`  ${c.category} (${c.analyses} analiz)`);
  c.top.forEach((x, i) => print(`    ${String(i + 1).padStart(2)}. ${x.term.padEnd(48)} ${x.count}`));
});
// Sağlama: yerleşik $group ile aynı sayımlar (terimlerde I/İ yoksa $toLower aynı anahtarı verir)
const builtin = d.analysis_results.aggregate([
  { $match: { label: 'fraud' } },
  { $unwind: '$triggers' },
  { $group: { _id: { c: '$triggers.category', t: '$triggers.term' }, n: { $sum: 1 } } },
]).toArray();
// Terim, $accumulator'ün kendi normalleştirmesiyle (accumulate → finalize) bulunur. Sayaç Map'tir:
// 'constructor' gibi terimler düz nesnede prototipten değer okurdu (#146).
const expected = new Map();
for (const r of builtin) {
  const [first] = U.topTermsFinalize(U.topTermsAccumulate(U.topTermsInit(), r._id.t));
  if (!first) continue;
  const byTerm = expected.get(r._id.c) || new Map();
  byTerm.set(first.term, (byTerm.get(first.term) || 0) + r.n);
  expected.set(r._id.c, byTerm);
}
let termMismatch = 0;
for (const c of terms) for (const x of c.top) if (expected.get(c.category).get(x.term) !== x.count) termMismatch += 1;
check(terms.length > 0 && termMismatch === 0, `${terms.length} kategori; $accumulator sayıları yerleşik $group sayımıyla aynı (uyumsuz: ${termMismatch})`);
check(terms.every((c) => c.top.length <= 10 && c.top.every((x, i) => i === 0 || c.top[i - 1].count >= x.count)), 'her kategoride en çok 10 terim, sayıya göre azalan');

// 4) Kabuk yardımcıları
print('\n## 4) Kabuk yardımcıları');
const busy = d.messages.aggregate([{ $group: { _id: '$userId', n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 1 }]).toArray()[0];
const busyEmail = d.users.findOne({ _id: busy._id }, { email: 1 }).email;
for (const email of ['demo.korunan@example.com', busyEmail]) {
  print(`\nfraudshield.userSummary('${email}')`);
  const s = fraudshield.userSummary(email);
  printjson(s);
  check(s.email === email && !('passwordHash' in s), 'kullanıcı bulundu, parola özeti yok');
}
print("\nfraudshield.weeklyReport('2026-12-07')");
const w = fraudshield.weeklyReport('2026-12-07');
printjson(w);
const bandSum = Object.values(w.riskBandsByFunction).reduce((n, x) => n + x, 0);
check(w.week === '2026-12-07' && w.summary.total > 0 && bandSum === w.summary.total, `hafta özeti dolu; $function bantlarının toplamı (${bandSum}) summary toplamıyla aynı`);

print(failures ? `\nSONUÇ: ${failures} kontrol başarısız` : '\nSONUÇ: 2 $function + 1 $accumulator seed veride doğru; 2 kabuk yardımcısı çalışıyor');
if (failures) quit(1);

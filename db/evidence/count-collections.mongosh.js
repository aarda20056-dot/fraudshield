// K4-03 sayım kanıtı: fraudshield veritabanında 23 collection + 1 timeseries = 24.
// system.* (system.buckets.risk_events, system.views) ve view'lar sayılmaz.
// Çalıştırma: bash db/evidence/03-collections.sh

const DB_NAME = process.env.FS_DB_NAME || 'fraudshield';
const t = db.getSiblingDB(DB_NAME);
const infos = t.getCollectionInfos({}, { nameOnly: false });

const visible = infos.filter((c) => !c.name.startsWith('system.')).sort((a, b) => a.name.localeCompare(b.name));
const hidden = infos.filter((c) => c.name.startsWith('system.')).map((c) => c.name);
const collections = visible.filter((c) => c.type === 'collection');
const timeseries = visible.filter((c) => c.type === 'timeseries');
const views = visible.filter((c) => c.type === 'view');

print(`# ${DB_NAME}: koleksiyonlar (mongo ${db.version()})\n`);
print(`${'ad'.padEnd(24)} ${'tür'.padEnd(11)} ${'doğrulayıcı'.padEnd(12)} indeks`);
// View'ların indeksi yoktur; getIndexes() view'da hata verir (Namespace ... is a view, not a collection).
for (const c of visible.filter((v) => v.type !== 'view')) {
  const hasValidator = c.options && c.options.validator ? 'var' : '-';
  const idx = t.getCollection(c.name).getIndexes().map((i) => i.name).filter((n) => n !== '_id_');
  print(`${c.name.padEnd(24)} ${c.type.padEnd(11)} ${hasValidator.padEnd(12)} ${idx.join(', ') || '-'}`);
}
print(`\nsayılmayan system.*: ${hidden.join(', ') || '-'}`);
print(`sayılmayan view: ${views.map((v) => v.name).join(', ') || '-'}`);
print(`\ncollection: ${collections.length} (doğrulayıcılı: ${collections.filter((c) => c.options && c.options.validator).length})`);
print(`timeseries: ${timeseries.length} (${timeseries.map((c) => c.name).join(', ')})`);
print(`TOPLAM: ${collections.length} + ${timeseries.length} = ${collections.length + timeseries.length}`);

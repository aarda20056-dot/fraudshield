#!/usr/bin/env bash
# K4-10 (#46): ölçüm betiği fraudshield'i değiştirmiyor mu? Başarılı koşu ve hata senaryosu.
#   bash db/evidence/performance-safety.sh [çıktı-klasörü]
# Kendi geçici MongoDB konteynerini açar (asıl fraudshield-mongo'ya dokunmaz), küçük seed yükler, önceden
# var olan profiler kayıtları ve özel slowms / sampleRate ayarı bırakır. Sonra 10-performance.sh'i iki kez çalıştırır:
#   1) FAIL_AT=esr: ölçümün ortasında (indeksler oluşturulmuş, profiler açıkken) hata → çıkış kodu 0 olmamalı
#   2) hatasız koşu
# Her koşudan önce ve sonra alınan durum birebir aynı olmalıdır: belge özetleri (dbHash), indeksler ve gizlilikleri,
# system.profile kayıtları, profiler ayarları, veritabanı listesi. Fark varsa çıkış kodu 1.
# Ön koşul: docker, `npm ci`.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="${1:-${TMPDIR:-/tmp}/fraudshield-evidence/10-performance-safety}"
NAME="fs-perf-safety-$$"
mkdir -p "$OUT"
MONGO_ADMIN_PASSWORD="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(16).toString("hex"))')"
export MONGO_ADMIN_PASSWORD MONGO_CONTAINER="$NAME"
export MONGO_INITDB_ROOT_USERNAME=admin MONGO_INITDB_ROOT_PASSWORD="$MONGO_ADMIN_PASSWORD"
WORK="$(mktemp -d)"
trap 'docker rm -f "$NAME" > /dev/null 2>&1 || true; rm -rf "$WORK"' EXIT

docker run -d --name "$NAME" -p 127.0.0.1::27017 -e MONGO_INITDB_ROOT_USERNAME -e MONGO_INITDB_ROOT_PASSWORD mongo:7.0 > /dev/null
sh_mongo() { docker exec -i "$NAME" bash -c 'mongosh --quiet "mongodb://admin:${MONGO_INITDB_ROOT_PASSWORD}@127.0.0.1:27017/fraudshield?authSource=admin" '"$1"; }
# Entrypoint kurulum sırasında sunucuyu bir kez yeniden başlatır; port dışarıdan açılınca hazırdır.
PORT="$(docker port "$NAME" 27017/tcp | head -n 1 | sed 's/.*://')"
export SEED_MONGO_URI="mongodb://admin:${MONGO_ADMIN_PASSWORD}@127.0.0.1:${PORT}/fraudshield?authSource=admin"
(cd "$ROOT" && node -e '
  const { MongoClient } = require("mongodb");
  (async () => {
    for (let i = 0; i < 60; i += 1) {
      const c = new MongoClient(process.env.SEED_MONGO_URI, { serverSelectionTimeoutMS: 1000 });
      try { await c.connect(); await c.db().command({ ping: 1 }); await c.close(); return; } catch { await c.close(); }
      await new Promise((r) => setTimeout(r, 1000));
    }
    throw new Error("mongo hazır olmadı");
  })();')
(cd "$ROOT" && node -e '
  const { mongoose } = require("./packages/db-models");
  const { applyInitScript } = require("./packages/db-models/scripts/init-schema.js");
  (async () => {
    const c = new mongoose.mongo.MongoClient(process.env.SEED_MONGO_URI);
    await c.connect(); await applyInitScript(c.db()); await c.close();
  })();')
(cd "$ROOT" && npm run -s seed -- --reset --small --quiet)

# Önceden var olan profiler verisi ve varsayılandan farklı ayarlar.
sh_mongo '--eval "db.setProfilingLevel(2); for (let i = 0; i < 5; i += 1) db.settings.findOne({ _id: String(i) }); db.setProfilingLevel(1, { slowms: 5000, sampleRate: 0.5 })"' > /dev/null

snapshot() {
  sh_mongo '--file /dev/stdin' <<'JS'
const colls = db.getCollectionInfos({ type: 'collection' }).map((c) => c.name).filter((n) => !n.startsWith('system.')).sort();
const { was, slowms, sampleRate } = db.getProfilingStatus();
const profile = db.system.profile.find().toArray();
print(EJSON.stringify({
  veritabanlari: db.adminCommand({ listDatabases: 1, nameOnly: true }).databases.map((d) => d.name),
  profiler: { was, slowms, sampleRate },
  profilKaydi: { sayi: profile.length, ozet: require('crypto').createHash('md5').update(EJSON.stringify(profile)).digest('hex') },
  belgeOzeti: db.runCommand({ dbHash: 1 }).md5,
  indeksler: Object.fromEntries(colls.map((c) => [c, db.getCollection(c).getIndexes().map((i) => i.name + (i.hidden ? ' (GİZLİ)' : '')).sort()])),
}, null, 1));
JS
}

BAD=0
check() { # check <başlık> <beklenen: hata|başarı> [FAIL_AT]
  local code=0
  snapshot > "$WORK/before.json"
  FAIL_AT="${3:-}" bash "$ROOT/db/evidence/10-performance.sh" "$WORK/out" > "$WORK/run.log" 2>&1 || code=$?
  snapshot > "$WORK/after.json"
  echo "## $1"
  if [ "$2" = hata ] && [ "$code" -ne 0 ] && grep -q 'FAIL_AT=esr' "$WORK/run.log"; then echo "çıkış kodu $code (hata bekleniyordu): tamam"
  elif [ "$2" = başarı ] && [ "$code" -eq 0 ]; then echo "çıkış kodu 0: tamam"
  else echo "çıkış kodu $code: BEKLENMİYORDU"; tail -n 20 "$WORK/run.log"; BAD=1; fi
  if diff "$WORK/before.json" "$WORK/after.json"; then echo "önce = sonra: aynı"; else echo "önce ve sonra: FARKLI"; BAD=1; fi
  echo
}

{
  echo "# K4-10 ölçüm betiği fraudshield'i değiştirmiyor (geçici konteyner, küçük seed)"
  echo
  check "Hata senaryosu: FAIL_AT=esr" hata esr
  check "Hatasız koşu" başarı
  echo "## Karşılaştırılan durum (indeksler hariç)"
  node -e 'const s = JSON.parse(require("node:fs").readFileSync(0, "utf8")); delete s.indeksler; console.log(JSON.stringify(s, null, 1))' < "$WORK/after.json"
  echo
  if [ "$BAD" -eq 0 ]; then echo "SONUÇ: iki koşuda da fraudshield değişmedi"; else echo "SONUÇ: FARK VAR"; fi
  exit "$BAD"
} | tee "$OUT/04-safety.txt"

#!/usr/bin/env bash
# ort-08-collections.mongosh.js için sızıntı sınaması.
#
# Geçici bir veritabanına (fs_ort08_selftest) 24 koleksiyonun her birine, hassas alanları sahte
# değerlerle dolu bir belge yazar; betiği o veritabanında çalıştırır ve sahte değerlerin hiçbirinin
# çıktıda geçmediğini, 24 örneğin de basıldığını denetler. Sahte değerlerin bir kısmı izinli bir üst
# alanın içine (preferences, meta, members[], settings.value ...) saklanır: yaprak yol listesi dışında
# kalan iç alanların da gizli kaldığı böyle sınanır. İkinci koşuda settings.value'nun bilinen sayısal
# ayarda göründüğü denetlenir. Sonunda geçici veritabanını siler.
# fraudshield veritabanına dokunmaz.
#
# Depo kökünden, mongo konteyneri healthy iken: bash db/evidence/ort-08-collections.selftest.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
CONTAINER="${MONGO_CONTAINER:-fraudshield-mongo}"
TEST_DB="fs_ort08_selftest"
export MSYS_NO_PATHCONV=1 # Git Bash konteyner içi /tmp/... yollarını çevirmesin
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
# docker cp ana makinedeki yolu ister; Windows Git Bash'te cygpath -w, başka yerde olduğu gibi.
host() { if command -v cygpath >/dev/null 2>&1; then cygpath -w "$1"; else printf '%s' "$1"; fi; }

msh() { # msh <konteynerdeki dosya>
  docker exec -e FS_DB_NAME="$TEST_DB" "$CONTAINER" sh -c \
    "mongosh --quiet -u admin -p \"\$MONGO_INITDB_ROOT_PASSWORD\" --authenticationDatabase admin --file $1"
}

# Her hassas değer aynı işareti taşır; çıktıda "SIZINTI" geçerse alan dışarı sızmış demektir.
cat > "$WORK/seed.js" <<'JS'
const t = db.getSiblingDB(process.env.FS_DB_NAME);
t.dropDatabase();
const S = (k) => `SIZINTI-${k}`;
const now = new Date();
const id = () => new ObjectId();
const mail = (k) => `sizinti-${k}@example.com`;
const phone = '+905559990001'; // SIZINTI işaretini taşımadığı için ayrıca aranır
const docs = {
  users: { email: mail('user'), passwordHash: S('hash'), fullName: S('ad'), role: 'user', preferences: { notifications: { email: true, inApp: true, extra: S('bildirim-ic') }, shareMessageText: false, secret: S('tercih-ic') }, createdAt: now },
  roles: { name: 'user', permissions: ['messages:analyze', { note: S('izin-ic') }], createdAt: now },
  devices: { userId: id(), deviceKey: S('cihaz'), userAgent: S('tarayici'), lastSeenAt: now, createdAt: now },
  sessions: { userId: id(), refreshTokenHash: S('belirtec'), expiresAt: now, createdAt: now },
  family_groups: { name: S('grup-adi'), ownerId: id(), members: [{ userId: id(), role: 'protected', joinedAt: now, email: mail('uye') }], invites: [{ email: mail('davet'), token: S('token'), role: 'guardian', expiresAt: now, acceptedAt: null }], createdAt: now },
  messages: { userId: id(), channel: 'sms', sender: phone, text: S('metin'), subject: S('konu'), senderDomain: S('alan'), senderKind: 'phone', countryCode: 'TR', analysis: { label: 'fraud', riskScore: 90, riskLevel: 'high', modelVersion: 'stub-0.1', note: S('analiz-ic') }, links: [{ url: `http://${S('adres')}.example/x`, verdict: 'malicious', source: { name: S('kaynak-ic') } }], createdAt: now },
  analysis_results: { messageId: id(), userId: id(), label: 'fraud', probabilities: { normal: 0.05, advertisement: 0.05, fraud: 0.9, debug: S('olasilik-ic') }, steps: [{ name: 'classify', durationMs: 12, input: S('adim-ic') }], riskScore: 90, riskLevel: 'high', modelVersion: 'stub-0.1', triggers: [{ term: S('tetik'), category: 'cargo', weight: 0.5, patternCode: 'CAR-001' }], recommendations: [S('oneri')], familyNotified: true, createdAt: now },
  user_feedback: { userId: id(), messageId: id(), messageText: S('geri-metin'), note: S('not'), isCorrect: false, status: 'pending', createdAt: now },
  link_checks: { urlHash: S('ozet'), url: `http://${S('link')}.example`, domain: S('domain'), verdict: 'safe', source: 'blacklist', rawResponse: { x: S('ham') }, checkedAt: now },
  blacklisted_domains: { domain: `${S('kara')}.example`.toLowerCase(), note: S('kara-not'), source: 'manual', isActive: true, addedAt: now },
  scam_categories: { slug: 'cargo', name: 'Kargo', parentId: null, ancestors: [], level: 0 },
  scam_patterns: { code: 'CAR-001', categorySlug: 'cargo', type: 'keyword', pattern: S('kalip'), weight: 0.5, isActive: true },
  complaints: { userId: id(), messageId: id(), reportedNumber: phone, category: 'cargo', clientReferenceNo: S('ref'), complaintNo: 'CMP-2026-ABCDEFGH', status: 'received', statusHistory: [{ status: 'received', at: now, note: S('durum-notu') }], rawSoapEnvelope: { request: S('zarf'), response: S('yanit') }, createdAt: now },
  institution_complaints: { complaintNo: 'CMP-2026-ABCDEFGH', clientReferenceNo: S('ref2'), reportedNumber: phone, messageText: S('kurum-metin'), reporterId: S('bildiren'), category: 'cargo', status: 'RECEIVED', receivedAt: now },
  reported_numbers: { number: phone, reportCount: 1, firstReportedAt: now, lastReportedAt: now },
  notifications: { userId: id(), eventType: 'FAMILY_INVITE', channel: 'email', payload: { email: mail('alici'), text: S('payload') }, title: S('baslik'), body: S('govde'), dedupeKey: S('anahtar'), lastError: S('hata'), status: 'sent', attempts: 1, createdAt: now },
  notification_templates: { eventType: 'FAMILY_INVITE', channel: 'email', subject: S('sablon-konu'), body: S('sablon-govde'), variables: ['link'], updatedAt: now },
  training_samples: { sampleId: 'tsc-000001', text: S('ornek-metin'), sourceUrl: S('kaynak'), textHash: S('metin-ozet'), label: 'fraud', source: 'dataset', split: 'train', datasetVersion: 'v1', createdAt: now },
  model_versions: { version: 'v1', algorithm: 'tfidf-lr', classCounts: { normal: 1, advertisement: 1, fraud: 1, sample: S('sayim-ic') }, metrics: { macroF1: 0.9, perClass: [{ x: S('metrik-ic') }] }, hyperparams: { x: S('parametre') }, datasetHash: S('veri-ozet'), datasetVersion: 'v1', isActive: true, trainedAt: now },
  daily_stats: { _id: '2026-12-18', totals: { count: 1, label: { fraud: 1, sample: S('toplam-ic') }, note: S('toplam-not') }, hourly: { '10': { note: S('saatlik') } }, updatedAt: now },
  audit_logs: { actorId: id(), actorRole: 'user', action: 'auth.login', resource: { type: 'user', id: S('kaynak-id') }, details: { email: mail('denetim') }, requestId: '00000000-0000-4000-8000-000000000000', ip: '203.0.113.77', at: now },
  education_contents: { slug: 'kargo', title: 'Kargo dolandırıcılığı', summary: S('ozet-metin'), body: S('egitim-govde'), categorySlug: 'cargo', tags: ['kargo', { x: S('etiket-ic') }], updatedAt: now },
  settings: { _id: 'risk.mediumThreshold', value: { text: S('ayar-ic') }, description: S('aciklama'), updatedBy: id(), updatedAt: now },
};
for (const [name, doc] of Object.entries(docs)) t.getCollection(name).insertOne(doc);
t.createCollection('risk_events', { timeseries: { timeField: 'ts', metaField: 'meta' } });
t.risk_events.insertOne({ ts: now, meta: { label: 'fraud', riskLevel: 'high', channel: 'sms', category: 'cargo', user: mail('meta') }, riskScore: 90 });
print(`yazıldı: ${Object.keys(docs).length + 1} koleksiyon`);
JS

docker cp "$(host "$WORK/seed.js")" "$CONTAINER:/tmp/ort08-selftest-seed.js"
docker cp "$(host "$ROOT/db/evidence/ort-08-collections.mongosh.js")" "$CONTAINER:/tmp/ort08.js"
msh /tmp/ort08-selftest-seed.js
out="$(msh /tmp/ort08.js)"
# İkinci koşu: bilinen sayısal ayar sayı taşıyınca görünür olmalı.
cat > "$WORK/settings.js" <<'JS'
const t = db.getSiblingDB(process.env.FS_DB_NAME);
t.settings.deleteMany({});
t.settings.insertOne({ _id: 'risk.highThreshold', value: 70, description: 'SIZINTI-aciklama2', updatedAt: new Date() });
JS
docker cp "$(host "$WORK/settings.js")" "$CONTAINER:/tmp/ort08-selftest-settings.js"
msh /tmp/ort08-selftest-settings.js
out2="$(msh /tmp/ort08.js)"
printf 'db.getSiblingDB("%s").dropDatabase()\n' "$TEST_DB" > "$WORK/drop.js"
docker cp "$(host "$WORK/drop.js")" "$CONTAINER:/tmp/ort08-selftest-drop.js"
msh /tmp/ort08-selftest-drop.js >/dev/null

fail=0
leaks="$(printf '%s\n' "$out" | grep -ciE 'SIZINTI|sizinti-|5559990001|203\.0\.113\.77' || true)"
samples="$(printf '%s\n' "$out" | grep -c '^### ' || true)"
empty="$(printf '%s\n' "$out" | grep -c '^(boş)$' || true)"
echo "sızan satır: $leaks (beklenen 0)"
echo "basılan örnek: $samples (beklenen 24), boş örnek: $empty (beklenen 0)"
[ "$leaks" -eq 0 ] || { printf '%s\n' "$out" | grep -iE 'SIZINTI|sizinti-|5559990001|203\.0\.113\.77'; fail=1; }
[ "$samples" -eq 24 ] && [ "$empty" -eq 0 ] || fail=1
hidden="$(printf '%s\n' "$out" | grep -c '\[gizli\]' || true)"
# listedeki yaprakta nesne çıkan 4 yer: roles.permissions, messages.links.source, education_contents.tags, settings.value
echo "[gizli] yazılan alan: $hidden (beklenen 4)"
[ "$hidden" -eq 4 ] || fail=1
# Yaprak yollar hâlâ basılıyor mu (aşırı gizleme de hata)
for want in '"inApp": true' '"fraud": 0.9' '"durationMs": 12' '"riskLevel": "high"' '"role": "protected"'; do
  printf '%s\n' "$out" | grep -qF "$want" || { echo "eksik yaprak: $want"; fail=1; }
done
leaks2="$(printf '%s\n' "$out2" | grep -ciE 'SIZINTI' || true)"
printf '%s\n' "$out2" | grep -qF '"value": 70' && echo "settings.value sayısal ayarda görünür: evet" || { echo "settings.value sayısal ayarda görünmedi"; fail=1; }
[ "$leaks2" -eq 0 ] || fail=1
[ "$fail" -eq 0 ] && echo "SONUÇ: geçti" || { echo "SONUÇ: KALDI"; exit 1; }

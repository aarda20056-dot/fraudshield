#!/usr/bin/env bash
# K3-10 kanıtı: complaint-soap ve notification kendi DB kullanıcılarıyla mı bağlanıyor,
# yetki dışı yazma reddediliyor mu (docs/decisions.md §5, §13.3, §13.7).
#
# Depo kökünden, compose yığını ayaktayken:
#   bash services/complaint-soap/scripts/evidence-db-users.sh [çıktı-klasörü]
# Çıktı klasörü verilmezse geçici bir klasöre yazılır. Depodaki kanıtı yenilemek için:
#   bash services/complaint-soap/scripts/evidence-db-users.sh docs/evidence/mongo/k3-10-service-users
#
# Parolalar .env'den okunur (ENV_FILE ile başka dosya verilebilir) ve dosyalara yazılmaz;
# bağlantı dizelerinde kullanıcı adı dışındaki her şey maskelenir.
# Veri değiştirmez: yazma yetkisi, hiçbir belgeyle eşleşmeyen updateOne/deleteOne ile sınanır
# (yetki varsa matchedCount 0 döner, yoksa Unauthorized). İkisi AYRI sınanır: rollerde update var,
# remove yoksa tek deneme ikisini de "izin yok" gösterir. insertOne belge yazacağı için denenmez;
# insert yetkisi 02-roles-privileges.txt'deki ayrıcalık listesinden okunur.
# Beklenen değerler: docs/nosql/authz.md §2 (rol-ayrıcalık matrisi).
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
OUT="${1:-${TMPDIR:-/tmp}/fraudshield-evidence/k3-10-service-users}"
ENV_FILE="${ENV_FILE:-$ROOT/.env}"
MONGO_CONTAINER="${MONGO_CONTAINER:-fraudshield-mongo}"
PROJECT="${COMPOSE_PROJECT:-fraudshield}"
export MSYS_NO_PATHCONV=1   # Git Bash: konteyner içi yolları Windows yoluna çevirme
mkdir -p "$OUT"

if [ ! -f "$ENV_FILE" ]; then echo ".env yok: $ENV_FILE (ENV_FILE ile verin)"; exit 1; fi
# Yalnız MONGO_*_PASSWORD satırları okunur; .env'nin geri kalanı (ör. MAIL_FROM'daki <…>) kabukta
# çalıştırılmaz.
while IFS='=' read -r key value; do
  case "$key" in
    MONGO_*_PASSWORD) value="${value%$'\r'}"; value="${value#\"}"; value="${value%\"}"; export "$key=$value" ;;
  esac
done < "$ENV_FILE"

header() { printf '# %s\n# tarih: %s\n# komut: %s\n\n' "$1" "$(date -u +%FT%TZ)" "$2"; }
mask() { sed -E 's#://([^:/@]+):[^@]*@#://\1:***@#'; }
uri() { printf 'mongodb://%s:%s@localhost:27017/fraudshield?authSource=fraudshield' "$1" "$2"; }
msh() { docker exec "$MONGO_CONTAINER" mongosh --quiet "$@" 2>&1 | mask; }

# Her probe: <koleksiyon>:<beklenen yazma>; G = update, S = remove, GS = ikisi, - = hiçbiri
# (harfler docs/nosql/authz.md §2 ile aynı).
PROBE_JS='
const probes = PROBES.split(" ").filter(Boolean).map((p) => p.split(":"));
const s = db.runCommand({ connectionStatus: 1, showPrivileges: true }).authInfo;
print("kullanıcı:", JSON.stringify(s.authenticatedUsers), "| roller:", JSON.stringify(s.authenticatedUserRoles));
const attempt = (fn) => {
  try { fn(); return "izin var"; }
  catch (e) { return e.codeName === "Unauthorized" ? "izin yok" : "hata: " + e.message; }
};
const want = (expected, letter) => (expected.includes(letter) ? "izin var" : "izin yok");
let mismatch = 0;
for (const [coll, expected] of probes) {
  const _id = new ObjectId();   // hiçbir belgeyle eşleşmez
  const c = db.getCollection(coll);
  const results = [
    ["update", attempt(() => c.updateOne({ _id }, { $set: { k3_10_probe: true } })), want(expected, "G")],
    ["remove", attempt(() => c.deleteOne({ _id })), want(expected, "S")],
  ];
  for (const [op, result, wanted] of results) {
    const ok = result === wanted;
    if (!ok) mismatch++;
    print(`${coll.padEnd(24)} ${op}  ${result.padEnd(9)} beklenen: ${wanted}  ${ok ? "UYUMLU" : "AYKIRI"}`);
  }
}
print(mismatch === 0 ? "\nSONUÇ: hepsi beklendiği gibi" : `\nSONUÇ: ${mismatch} AYKIRI satır: rol, docs/nosql/authz.md §2 ile uyuşmuyor (rolün kaynağı db/init/03-roles.js; eski volume: bash db/apply-users.sh)`);
'

{
  header "Servislerin bağlantı dizesindeki DB kullanıcısı (parola maskeli)" "docker exec <konteyner> printenv MONGO_URI"
  for svc in complaint-soap notification gateway; do
    printf '%-15s ' "$svc"
    docker exec "${PROJECT}-${svc}-1" printenv MONGO_URI 2>&1 | mask
  done
  echo
  echo "Beklenen (docker-compose.yml + .env.example): complaint-soap → complaint_soap_rw, notification → notification_rw, gateway → gateway_rw."
} > "$OUT/01-compose-users.txt"

{
  header "Rol ve ayrıcalıklar (her kullanıcı kendi bağlantısıyla)" "db.runCommand({connectionStatus:1, showPrivileges:true})"
  for pair in "complaint_soap_rw:$MONGO_COMPLAINT_SOAP_PASSWORD" "notification_rw:$MONGO_NOTIFICATION_PASSWORD" "gateway_rw:$MONGO_GATEWAY_PASSWORD"; do
    user="${pair%%:*}"; pwd="${pair#*:}"
    echo "## $user"
    msh "$(uri "$user" "$pwd")" --eval '
      const a = db.runCommand({ connectionStatus: 1, showPrivileges: true }).authInfo;
      print("roller:", JSON.stringify(a.authenticatedUserRoles));
      const byRes = a.authenticatedUserPrivileges
        .filter((p) => p.resource.db === "fraudshield")
        .map((p) => `${p.resource.collection === "" ? "(tüm koleksiyonlar)" : p.resource.collection}: ${p.actions.filter((x) => ["find","insert","update","remove"].includes(x)).sort().join(",")}`);
      [...new Set(byRes)].sort().forEach((l) => print("  " + l));'
    echo
  done
} > "$OUT/02-roles-privileges.txt"

{
  header "Yazma yetkisi denemesi (eşleşmeyen updateOne ve deleteOne ayrı ayrı; veri değişmez)" "mongosh <kullanıcı> --eval PROBE_JS"
  echo "## complaint_soap_rw: yalnız institution_complaints'e yazabilmeli"
  msh "$(uri complaint_soap_rw "$MONGO_COMPLAINT_SOAP_PASSWORD")" --eval "const PROBES='institution_complaints:G complaints:- notifications:- messages:- users:-'; $PROBE_JS"
  echo
  echo "## gateway_rw: notifications'a yazamamalı (readAt'i notification servisi yazar, §13.3)"
  msh "$(uri gateway_rw "$MONGO_GATEWAY_PASSWORD")" --eval "const PROBES='complaints:G messages:S notifications:- institution_complaints:-'; $PROBE_JS"
  echo
  echo "## notification_rw: yalnız notifications'a yazabilmeli (fs_notification, #117)"
  msh "$(uri notification_rw "$MONGO_NOTIFICATION_PASSWORD")" --eval "const PROBES='notifications:G notification_templates:- users:- complaints:- institution_complaints:-'; $PROBE_JS"
} > "$OUT/03-write-probes.txt"

echo "Kanıtlar yazıldı: $OUT"; ls -1 "$OUT"

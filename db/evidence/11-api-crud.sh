#!/usr/bin/env bash
# K4-11 kanıtı (#47): servisler dar yetkili DB kullanıcılarıyla yeniden başlatıldıktan sonra API CRUD izi.
# Depo kökünden, `npm ci` yapılmış, tam seed (K4-05) yüklü ve yığın ayaktayken:
#   bash db/apply-users.sh                          # yalnız eski volume'da gerekir
#   docker compose up -d --build --wait
#   bash db/evidence/11-api-crud.sh [çıktı-klasörü]
# Çıktı klasörü verilmezse geçici klasöre yazılır. Depodakini bilerek yenilemek için:
#   bash db/evidence/11-api-crud.sh docs/evidence/mongo/11-authz
#
# 1) Beş servisi yeniden başlatır; hangi DB kullanıcısı ve rolüyle bağlandıklarını sunucudan okur.
# 2) K4-09 adımları (api-crud-trace.mjs): Read, Update ve audit_logs için Create.
# 3) Kalan adımlar (api-delete-trace.mjs): Create, readAt güncellemesi, iki Delete.
# 4) Servis ve mongod loglarında yetki hatası sayısı (0 olmalı). Sayacın çalıştığını göstermek için sonda
#    gateway_rw ile bilerek yasak bir yazma denenir; mongod logunda 1 kayıt görünmelidir.
#
# DİKKAT: yerel veritabanını değiştirir: bir geri bildirimi onaylar, eşikleri değiştirip (yarıda kalsa
# da) baştaki değerlerine döndürür ve audit_logs'a kayıt ekler. 3. adımın açtığı iki kullanıcı ve onlara ait kayıtlar sonda silinir.
# Beklenmeyen sonuçta çıkış kodu 1.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="${1:-${TMPDIR:-/tmp}/fraudshield-evidence/11-api-crud}"
CONTAINER="${MONGO_CONTAINER:-fraudshield-mongo}"
PROJECT="${COMPOSE_PROJECT:-fraudshield}"
GATEWAY_URL="${GATEWAY_URL:-http://127.0.0.1:8080}"
SERVICES=(gateway link-check notification complaint-soap ml-service)
mkdir -p "$OUT"
# .env source edilmez, metin olarak okunur (#160).
. "$ROOT/db/evidence/lib/load-env.sh"
load_env "${ENV_FILE:-$ROOT/.env}"
export MSYS_NO_PATHCONV=1

mongo_eval() { # parola konteynerin kendi ortamından okunur
  docker exec "$CONTAINER" mongosh --quiet --nodb --eval "
    const as = (user, variable, authDb) => connect('mongodb://' + user + ':' + encodeURIComponent(process.env[variable]) + '@localhost:27017/fraudshield?authSource=' + authDb);
    $1"
}

# ---------- 1) yeniden başlat ----------
sleep 1   # START tam saniyedir; hemen önce koşan 11-authz.sh'nin bilerek reddettirdiği işlemler sayıma girmesin
START="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
for s in "${SERVICES[@]}"; do docker restart "$PROJECT-$s-1" > /dev/null; done
for s in "${SERVICES[@]}"; do
  for _ in $(seq 1 60); do
    [ "$(docker inspect -f '{{.State.Health.Status}}' "$PROJECT-$s-1")" = healthy ] && break
    sleep 1
  done
  [ "$(docker inspect -f '{{.State.Health.Status}}' "$PROJECT-$s-1")" = healthy ] || { echo "$s healthy olmadı" >&2; exit 1; }
done

# ---------- 2-3) izler ----------
ADMIN_TOKEN="$(cd "$ROOT/gateway" && NODE_ENV=development node scripts/dev-token.js --role admin)"
USER_TOKEN="$(cd "$ROOT/gateway" && NODE_ENV=development node scripts/dev-token.js --role user)"
uri() { node -e 'const [user, variable, authDb] = process.argv.slice(1); process.stdout.write(`mongodb://${user}:${encodeURIComponent(process.env[variable])}@127.0.0.1:${process.env.MONGO_PORT || 27017}/fraudshield?authSource=${authDb}`)' "$@"; }
MONGO_ADMIN_URI="$(uri admin MONGO_ADMIN_PASSWORD admin)"
MONGO_ML_URI="$(uri ml_service MONGO_ML_SERVICE_PASSWORD fraudshield)"
export ADMIN_TOKEN USER_TOKEN MONGO_ADMIN_URI MONGO_ML_URI
BAD=0
(cd "$ROOT" && node db/evidence/api-crud-trace.mjs "$GATEWAY_URL") | tee "$OUT/02-api-crud-trace.txt" || BAD=1
(cd "$ROOT" && node db/evidence/api-delete-trace.mjs "$GATEWAY_URL") | tee "$OUT/03-delete-readat-trace.txt" || BAD=1

# ---------- 4) kullanıcılar ve loglar ----------
service_errors() { docker logs --since "$START" "$PROJECT-$1-1" 2>&1 | grep -ciE 'not authorized on|codeName.{1,5}Unauthorized' || true; }
mongod_errors() { docker logs --since "$START" "$CONTAINER" 2>&1 | grep -c '"Checking authorization failed"' || true; }
{
  echo "# K4-11 · servislerin DB kullanıcıları ve yetki hataları · yeniden başlatma: $START"
  echo
  echo "## Servislerin bağlantı dizesindeki kullanıcı (docker exec <konteyner> printenv MONGO_URI, parola maskeli)"
  for s in "${SERVICES[@]}"; do
    printf '%-15s %s\n' "$s" "$(docker exec "$PROJECT-$s-1" printenv MONGO_URI | sed -E 's#://([^:/@]+):[^@]*@#://\1:***@#')"
  done
  echo
  echo "## Sunucunun gördüğü açık bağlantılar (\$currentOp) ve bu kullanıcıların rolleri (db.getUsers())"
  mongo_eval '
    db = as("admin", "MONGO_INITDB_ROOT_PASSWORD", "admin");
    const roles = new Map(db.getUsers().users.map((u) => [u.user, u.roles.map((r) => `${r.role}@${r.db}`).join(", ")]));
    const rows = db.getSiblingDB("admin").aggregate([
      { $currentOp: { allUsers: true, idleConnections: true } }, { $unwind: "$effectiveUsers" },
      { $match: { "effectiveUsers.db": "fraudshield" } },
      { $group: { _id: "$effectiveUsers.user", n: { $sum: 1 } } }, { $sort: { _id: 1 } },
    ]).toArray();
    rows.forEach((r) => print(`${r._id.padEnd(18)} ${roles.get(r._id)}`));'
  echo
  echo "## readAt'i yazan servis: notification logu (requestId, 03'teki PATCH yanıtının X-Request-Id'si)"
  REQUEST_ID="$(grep -A40 '^PATCH .*/read$' "$OUT/03-delete-readat-trace.txt" | sed -nE 's/.*X-Request-Id: ([0-9a-f-]+).*/\1/p' | head -1)"
  docker logs --since "$START" "$PROJECT-notification-1" 2>&1 | grep -F "${REQUEST_ID:-yok}" | grep 'bildirim okundu' || { echo "HATA: log satırı bulunamadı"; BAD=1; }
  echo
  echo "## Yetki hatası sayısı (yeniden başlatmadan izin sonuna kadar)"
  for s in "${SERVICES[@]}"; do
    n="$(service_errors "$s")"; [ "$n" -eq 0 ] || BAD=1
    printf '%-15s %s\n' "$s" "$n"
  done
  n="$(mongod_errors)"; [ "$n" -eq 0 ] || BAD=1
  printf '%-15s %s   (mongod logu, "Checking authorization failed")\n' mongo "$n"
  echo
  echo "## Sayacın denetimi: gateway_rw ile bilerek yasak yazma, readAt'i gateway yazamaz"
  echo "db.notifications.updateOne({_id: new ObjectId()}, {\$set: {readAt: new Date()}})"
  mongo_eval '
    db = as("gateway_rw", "MONGO_GATEWAY_PASSWORD", "fraudshield");
    try { db.notifications.updateOne({ _id: new ObjectId() }, { $set: { readAt: new Date() } }); print("KABUL EDİLDİ (beklenmiyordu)"); }
    catch (e) { print(`reddedildi, kod ${e.code} (${e.codeName})`); }'
  sleep 1
  n="$(mongod_errors)"; [ "$n" -eq 1 ] || BAD=1
  echo "mongod logunda yetki hatası: $n (beklenen 1)"
  echo
  if [ "$BAD" -eq 0 ]; then echo "SONUÇ: CRUD izi dar yetkilerle hatasız, servislerde yetki hatası 0"; else echo "SONUÇ: BEKLENMEYEN DURUM VAR"; fi
  exit "$BAD"
} | tee "$OUT/04-service-users-and-logs.txt"

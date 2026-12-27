#!/usr/bin/env bash
# K4-08 kanıtı: gateway'in dört stats ucu, seed veride aynı parametrelerle çalışan mongosh
# pipeline çıktısıyla (db/aggregations/stats.mongosh.js) birebir aynı yanıtı verir.
# Depo kökünden, mongo konteyneri healthy, tam seed (K4-05) yüklü ve `npm ci` yapılmışken:
#   bash db/evidence/08-stats-api.sh [çıktı-klasörü]
# Çıktı klasörü verilmezse geçici klasöre yazılır. Depodakini bilerek yenilemek için:
#   bash db/evidence/08-stats-api.sh docs/evidence/mongo/08-stats-api
#
# Gateway yerelde (konteyner dışında) gateway_rw kullanıcısıyla başlar; JWT_SECRET her çalıştırmada
# rastgele üretilir ve hiçbir yere yazılmaz. Pencere "şimdi"dir: gateway ile mongosh aynı anı kullanır.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="${1:-${TMPDIR:-/tmp}/fraudshield-evidence/08-stats-api}"
CONTAINER="${MONGO_CONTAINER:-fraudshield-mongo}"
PORT="${GATEWAY_PORT:-18080}"
NOW="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
mkdir -p "$OUT"
. "$ROOT/db/evidence/lib/load-env.sh"; load_env "$ROOT/.env" || exit 1

export MSYS_NO_PATHCONV=1
MOUNT_SRC="$ROOT"
if MOUNT_W="$(cd "$ROOT" && pwd -W 2>/dev/null)"; then MOUNT_SRC="$MOUNT_W"; fi

WORK="$(mktemp -d)"
GATEWAY_PID=""
cleanup() {
  if [[ -n "$GATEWAY_PID" ]]; then kill "$GATEWAY_PID" 2>/dev/null || true; fi
  rm -rf "$WORK"
}
trap cleanup EXIT

# Parolalar URL kodlanır; ekrana yazılmaz.
JWT_SECRET="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("hex"))')"
MONGO_URI="$(node -e 'const p=encodeURIComponent(process.env.MONGO_GATEWAY_PASSWORD);process.stdout.write(`mongodb://gateway_rw:${p}@localhost:${process.env.MONGO_PORT||27017}/fraudshield?authSource=fraudshield`)')"
export JWT_SECRET MONGO_URI

(cd "$ROOT/gateway" && NODE_ENV=development PORT="$PORT" MODEL_BACKEND=stub LOG_LEVEL=warn node src/server.js) \
  > "$WORK/gateway.log" 2>&1 &
GATEWAY_PID=$!
for _ in $(seq 1 50); do
  if curl -fsS "http://127.0.0.1:$PORT/health" > /dev/null 2>&1; then break; fi
  sleep 0.2
done
ADMIN_TOKEN="$(cd "$ROOT/gateway" && NODE_ENV=development node scripts/dev-token.js --role admin)"
export ADMIN_TOKEN

# HTTP durum kodu. Gövde boru ile atılır: MSYS_NO_PATHCONV açıkken Windows curl'ü /dev/null'a yazamaz.
status() { curl -s -w '\n%{http_code}' "$@" | tail -n 1; }

compare() { # compare <weeks> <limit>
  local weeks="$1" limit="$2" dir="$WORK/mongosh-$1-$2"
  mkdir -p "$dir"
  docker run --rm --network "container:$CONTAINER" -v "$MOUNT_SRC:/repo:ro" \
    -v "$(cd "$dir" && (pwd -W 2>/dev/null || pwd)):/samples" \
    -e MONGO_ADMIN_PASSWORD -e REPO_DIR=/repo -e NOW="$NOW" -e WEEKS="$weeks" -e LIMIT="$limit" -e SAMPLES_DIR=/samples \
    mongo:7.0 bash -c "mongosh --quiet \"mongodb://admin:\${MONGO_ADMIN_PASSWORD}@localhost:27017/admin\" --file /repo/db/aggregations/stats.mongosh.js" \
    > /dev/null
  echo
  echo "## weeks=$weeks limit=$limit"
  (cd "$ROOT" && node db/evidence/stats-api-compare.mjs "http://127.0.0.1:$PORT" "$(cd "$dir" && (pwd -W 2>/dev/null || pwd))" "$weeks" "$limit")
}

{
  echo "# K4-08 stats uçları ↔ mongosh pipeline çıktısı · NOW≈$NOW · seed verisi"
  echo
  echo "## Yetki ve doğrulama (aynı gateway)"
  for ep in summary weekly-by-category top-reported-numbers malicious-domains; do
    anon="$(status "http://127.0.0.1:$PORT/api/v1/stats/$ep")"
    user_token="$(cd "$ROOT/gateway" && NODE_ENV=development node scripts/dev-token.js --role user)"
    as_user="$(status -H "Authorization: Bearer $user_token" "http://127.0.0.1:$PORT/api/v1/stats/$ep")"
    bad="$(status -H "Authorization: Bearer $ADMIN_TOKEN" "http://127.0.0.1:$PORT/api/v1/stats/$ep?weeks=27")"
    ok="$(status -H "Authorization: Bearer $ADMIN_TOKEN" "http://127.0.0.1:$PORT/api/v1/stats/$ep")"
    echo "/stats/$ep: belirteçsiz $anon · user $as_user · weeks=27 $bad · admin $ok"
  done
  echo
  echo "## Swagger UI (/api/v1/docs) sözleşmesindeki stats yolları"
  init_js="$(curl -s "http://127.0.0.1:$PORT/api/v1/docs/swagger-ui-init.js")"
  for ep in summary weekly-by-category top-reported-numbers malicious-domains; do
    if grep -q "\"/stats/$ep\"" <<< "$init_js"; then echo "/stats/$ep: görünüyor"; else echo "/stats/$ep: YOK"; fi
  done
  compare 8 10
  compare 1 1
  compare 26 50
  echo
  echo "## Parametresiz çağrı = weeks=8&limit=10"
  for ep in summary weekly-by-category top-reported-numbers malicious-domains; do
    a="$(curl -s -H "Authorization: Bearer $ADMIN_TOKEN" "http://127.0.0.1:$PORT/api/v1/stats/$ep")"
    b="$(curl -s -H "Authorization: Bearer $ADMIN_TOKEN" "http://127.0.0.1:$PORT/api/v1/stats/$ep?weeks=8&limit=10")"
    if [[ "$a" == "$b" ]]; then echo "/stats/$ep: aynı"; else echo "/stats/$ep: FARKLI"; fi
  done
} | tee "$OUT/01-api-vs-mongosh.txt"
echo "kanıt: $OUT"

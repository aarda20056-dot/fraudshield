#!/usr/bin/env bash
# K4-09 kanıtı: CRUD'un API üzerinden izi (education ve admin uçları) ve audit_logs'un admin DB
# kullanıcısıyla mongosh'tan okunması. Depo kökünden, mongo konteyneri healthy, tam seed (K4-05)
# yüklü ve `npm ci` yapılmışken:
#   bash db/evidence/09-api-crud.sh [çıktı-klasörü]
# Çıktı klasörü verilmezse geçici klasöre yazılır. Depodakini bilerek yenilemek için:
#   bash db/evidence/09-api-crud.sh docs/evidence/mongo/09-api-crud
#
# DİKKAT: yerel seed veritabanını değiştirir (bir geri bildirimi onaylar; eşikleri değiştirip geri alır).
# Gateway yerelde gateway_rw kullanıcısıyla başlar; JWT_SECRET her çalıştırmada rastgele üretilir.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="${1:-${TMPDIR:-/tmp}/fraudshield-evidence/09-api-crud}"
CONTAINER="${MONGO_CONTAINER:-fraudshield-mongo}"
PORT="${GATEWAY_PORT:-18080}"
mkdir -p "$OUT"
. "$ROOT/db/evidence/lib/load-env.sh"; load_env "$ROOT/.env" || exit 1

export MSYS_NO_PATHCONV=1
MOUNT_SRC="$ROOT"
if MOUNT_W="$(cd "$ROOT" && pwd -W 2>/dev/null)"; then MOUNT_SRC="$MOUNT_W"; fi
OUT_ABS="$(cd "$OUT" && (pwd -W 2>/dev/null || pwd))"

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
MONGO_ADMIN_URI="$(node -e 'const p=encodeURIComponent(process.env.MONGO_ADMIN_PASSWORD);process.stdout.write(`mongodb://admin:${p}@localhost:${process.env.MONGO_PORT||27017}/?authSource=admin`)')"
MONGO_ML_URI="$(node -e 'const p=encodeURIComponent(process.env.MONGO_ML_SERVICE_PASSWORD);process.stdout.write(`mongodb://ml_service:${p}@localhost:${process.env.MONGO_PORT||27017}/fraudshield?authSource=fraudshield`)')"
export JWT_SECRET MONGO_URI MONGO_ADMIN_URI MONGO_ML_URI

(cd "$ROOT/gateway" && NODE_ENV=development PORT="$PORT" MODEL_BACKEND=stub LOG_LEVEL=warn node src/server.js) \
  > "$WORK/gateway.log" 2>&1 &
GATEWAY_PID=$!
for _ in $(seq 1 50); do
  if curl -fsS "http://127.0.0.1:$PORT/health" > /dev/null 2>&1; then break; fi
  sleep 0.2
done
# Seed'deki demo admin ve kullanıcı kimlikleri yerine dev-token'ın varsayılanları kullanılır.
ADMIN_TOKEN="$(cd "$ROOT/gateway" && NODE_ENV=development node scripts/dev-token.js --role admin)"
USER_TOKEN="$(cd "$ROOT/gateway" && NODE_ENV=development node scripts/dev-token.js --role user)"
export ADMIN_TOKEN USER_TOKEN

(cd "$ROOT" && node db/evidence/api-crud-trace.mjs "http://127.0.0.1:$PORT") | tee "$OUT/01-api-crud-trace.txt"

# audit_logs'un REST ucu yoktur: admin DB kullanıcısıyla mongosh'tan okunur.
docker run --rm --network "container:$CONTAINER" -v "$MOUNT_SRC:/repo:ro" -e MONGO_ADMIN_PASSWORD \
  mongo:7.0 bash -c "mongosh --quiet \"mongodb://admin:\${MONGO_ADMIN_PASSWORD}@localhost:27017/admin\" --file /repo/db/evidence/audit-logs.mongosh.js" \
  | tee "$OUT/02-audit-logs-mongosh.txt"
echo "kanıtlar: $OUT_ABS"

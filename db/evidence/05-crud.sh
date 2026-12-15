#!/usr/bin/env bash
# K4-05 kanıtı: tam seed, tutarlılık denetimi ve CRUD örnekleri (önce/sonra çıktıları).
# Depo kökünden, mongo konteyneri healthy iken: bash db/evidence/05-crud.sh [çıktı-klasörü]
#
# 1) npm run seed -- --reset   (22 koleksiyonu boşaltıp yeniden doldurur; doğrulayıcılar 'error' kipinde)
# 2) npm run seed:check        (yetim referans ve uyumsuzluk sayıları)
# 3) db/evidence/crud.mongosh.js, mongosh --file ile
#
# Çıktı klasörü verilmezse geçici klasöre yazılır. Depodaki kanıtı bilerek yenilemek için:
#   bash db/evidence/05-crud.sh docs/evidence/mongo/05-crud
# SKIP_SEED=1 verilirse 1. adım atlanır (var olan seed verisi kullanılır).
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="${1:-${TMPDIR:-/tmp}/fraudshield-evidence/05-crud}"
CONTAINER="${MONGO_CONTAINER:-fraudshield-mongo}"
mkdir -p "$OUT"
. "$ROOT/db/evidence/lib/load-env.sh"; load_env "$ROOT/.env" || exit 1

if [ "${SKIP_SEED:-0}" != "1" ]; then
  (cd "$ROOT" && node db/seed/seed.js --reset) | tee "$OUT/01-seed.txt"
fi
(cd "$ROOT" && node db/seed/check.js) | tee "$OUT/02-seed-check.txt"

# Windows Git Bash yol dönüşümü: 03-collections.sh ile aynı çözüm.
export MSYS_NO_PATHCONV=1
MOUNT_SRC="$ROOT"
if MOUNT_W="$(cd "$ROOT" && pwd -W 2>/dev/null)"; then MOUNT_SRC="$MOUNT_W"; fi
docker run --rm --network "container:$CONTAINER" -v "$MOUNT_SRC:/repo:ro" -e MONGO_ADMIN_PASSWORD \
  mongo:7.0 bash -c 'mongosh --quiet "mongodb://admin:${MONGO_ADMIN_PASSWORD}@localhost:27017/fraudshield?authSource=admin" --file /repo/db/evidence/crud.mongosh.js' \
  | tee "$OUT/03-crud.txt"
echo "kanıtlar: $OUT"

#!/usr/bin/env bash
# K4-07 kanıtı: $function / $accumulator demo ve $function / $switch süre karşılaştırması.
# Depo kökünden, mongo konteyneri healthy ve tam seed (K4-05) yüklüyken:
#   bash db/evidence/07-udf.sh [çıktı-klasörü]
# Verilmezse geçici klasöre yazar. Depodakini yenilemek için: bash db/evidence/07-udf.sh docs/evidence/mongo/07-udf
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="${1:-${TMPDIR:-/tmp}/fraudshield-evidence/07-udf}"
CONTAINER="${MONGO_CONTAINER:-fraudshield-mongo}"
mkdir -p "$OUT"
. "$ROOT/db/evidence/lib/load-env.sh"; load_env "$ROOT/.env" || exit 1

# Windows Git Bash yol dönüştürmesini kapat (03-collections.sh'deki açıklama).
export MSYS_NO_PATHCONV=1
MOUNT_SRC="$ROOT"
if MOUNT_W="$(cd "$ROOT" && pwd -W 2>/dev/null)"; then MOUNT_SRC="$MOUNT_W"; fi

run() { # run <betik> <çıktı-dosyası>
  docker run --rm --network "container:$CONTAINER" -v "$MOUNT_SRC:/repo:ro" -e MONGO_ADMIN_PASSWORD -e REPO_DIR=/repo -e RUNS \
    mongo:7.0 bash -c "mongosh --quiet \"mongodb://admin:\${MONGO_ADMIN_PASSWORD}@localhost:27017/admin\" --file /repo/$1" \
    | tee "$OUT/$2"
}

run db/evidence/udf-demo.mongosh.js 01-udf-demo.txt
run db/evidence/udf-benchmark.mongosh.js 02-function-vs-switch.txt
echo "kanıtlar: $OUT"

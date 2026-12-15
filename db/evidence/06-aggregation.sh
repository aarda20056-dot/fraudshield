#!/usr/bin/env bash
# K4-06 kanıtı: dört stats pipeline'ı, sağlama, üç ek pipeline ve explain özeti.
# Depo kökünden, mongo konteyneri healthy ve tam seed (K4-05) yüklüyken:
#   bash db/evidence/06-aggregation.sh [çıktı-klasörü] [örnek-klasörü]
# Çıktı klasörü verilmezse geçici klasöre yazılır, depodaki kanıt değişmez. Depodakini bilerek yenilemek için:
#   bash db/evidence/06-aggregation.sh docs/evidence/mongo/06-aggregation docs/nosql/samples
# İkinci argüman verilirse stats-<uç>.json örnek yanıtları oraya yazılır (Kişi 5 ve Kişi 2 için).
# NOW ortam değişkeni pencereyi sabitler (ör. NOW=2026-12-13T18:00:00+03:00); yoksa şimdi.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="${1:-${TMPDIR:-/tmp}/fraudshield-evidence/06-aggregation}"
SAMPLES="${2:-}"
CONTAINER="${MONGO_CONTAINER:-fraudshield-mongo}"
NOW="${NOW:-$(date -u +%Y-%m-%dT%H:%M:%SZ)}"
mkdir -p "$OUT"
. "$ROOT/db/evidence/lib/load-env.sh"; load_env "$ROOT/.env" || exit 1

# Windows Git Bash yol dönüştürmesini kapat (03-collections.sh'deki açıklama).
export MSYS_NO_PATHCONV=1
MOUNT_SRC="$ROOT"
if MOUNT_W="$(cd "$ROOT" && pwd -W 2>/dev/null)"; then MOUNT_SRC="$MOUNT_W"; fi

SAMPLE_ARGS=()
if [[ -n "$SAMPLES" ]]; then
  mkdir -p "$SAMPLES"
  SAMPLES_ABS="$(cd "$SAMPLES" && (pwd -W 2>/dev/null || pwd))"
  SAMPLE_ARGS=(-v "$SAMPLES_ABS:/samples" -e SAMPLES_DIR=/samples)
fi

run() { # run <betik> <çıktı-dosyası> [ek docker argümanları]
  local script="$1" out="$2"; shift 2
  docker run --rm --network "container:$CONTAINER" -v "$MOUNT_SRC:/repo:ro" \
    -e MONGO_ADMIN_PASSWORD -e REPO_DIR=/repo -e NOW="$NOW" "$@" \
    mongo:7.0 bash -c "mongosh --quiet \"mongodb://admin:\${MONGO_ADMIN_PASSWORD}@localhost:27017/admin\" --file /repo/$script" \
    | tee "$OUT/$out"
}

run db/aggregations/stats.mongosh.js 01-stats.txt ${SAMPLE_ARGS[@]+"${SAMPLE_ARGS[@]}"}
run db/aggregations/cross-check.mongosh.js 02-cross-check.txt
run db/aggregations/extras.mongosh.js 03-extras.txt
run db/aggregations/explain.mongosh.js 04-explain.txt
echo "kanıtlar: $OUT"

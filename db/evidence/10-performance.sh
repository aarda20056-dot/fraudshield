#!/usr/bin/env bash
# K4-10 kanıtı (#46): performans indeksleri ve önce/sonra explain ölçümü.
# Depo kökünden, mongo konteyneri healthy ve tam seed (K4-05) yüklüyken:
#   bash db/evidence/10-performance.sh [çıktı-klasörü]
# Çıktı klasörü verilmezse geçici klasöre yazılır, depodaki kanıt değişmez. Depodakini bilerek yenilemek için:
#   NOW=2026-12-13T15:00:00Z bash db/evidence/10-performance.sh docs/evidence/mongo/10-performance
#
# 1) db/init/02-indexes.js'i uygular (var olan volume'a da; tekrar çalıştırılabilir).
# 2) db.messages.getIndexes() ve diğer koleksiyonların indeks listesi.
# 3) db/evidence/performance.mongosh.js: hideIndex/unhideIndex ile önce/sonra, ESR, kapsayan sorgu,
#    tam/partial boyut, tek aktif model, kova kazancı, profiler ve $indexStats. Veriyi değiştirmez.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="${1:-${TMPDIR:-/tmp}/fraudshield-evidence/10-performance}"
CONTAINER="${MONGO_CONTAINER:-fraudshield-mongo}"
NOW="${NOW:-$(date -u +%Y-%m-%dT%H:%M:%SZ)}"
mkdir -p "$OUT"

# .env source edilmez (boşluklu MAIL_FROM gibi değerler bash'te komut sanılır, #160): yalnız gereken
# anahtar metin olarak okunur. #165 birleşince db/evidence/lib/load-env.sh'e geçilir.
MONGO_ADMIN_PASSWORD="${MONGO_ADMIN_PASSWORD:-$(sed -n 's/^MONGO_ADMIN_PASSWORD=//p' "$ROOT/.env" | tail -n 1 | tr -d '\r' | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'$/\1/")}"
export MONGO_ADMIN_PASSWORD

# Windows Git Bash yol dönüştürmesini kapat (03-collections.sh'deki açıklama).
export MSYS_NO_PATHCONV=1
MOUNT_SRC="$ROOT"
if MOUNT_W="$(cd "$ROOT" && pwd -W 2>/dev/null)"; then MOUNT_SRC="$MOUNT_W"; fi
OUT_ABS="$(cd "$OUT" && (pwd -W 2>/dev/null || pwd))"

run() { # run <betik> <çıktı-dosyası>
  local script="$1" out="$2"
  docker run --rm --network "container:$CONTAINER" -v "$MOUNT_SRC:/repo:ro" -v "$OUT_ABS:/out" \
    -e MONGO_ADMIN_PASSWORD -e REPO_DIR=/repo -e NOW="$NOW" -e OUT_DIR=/out \
    mongo:7.0 bash -c "mongosh --quiet \"mongodb://admin:\${MONGO_ADMIN_PASSWORD}@localhost:27017/admin\" --file /repo/$script" \
    | tee "$OUT/$out"
}

run db/init/02-indexes.js 01-apply.txt
run db/evidence/get-indexes.mongosh.js 02-getIndexes.txt
run db/evidence/performance.mongosh.js 03-measure.txt
echo "kanıtlar: $OUT"

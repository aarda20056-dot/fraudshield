#!/usr/bin/env bash
# K4-10 kanıtı (#46), grafik eşleşmesi: admin panosundaki 4 grafik/kutucuk = 4 stats ucu = 4 pipeline.
# Önkoşul: #147 (K4-08 stats uçları) main'de; depo kökünden yığın açık ve tam seed yüklü:
#   echo VITE_USE_MOCKS=false >> .env          # ön yüz gerçek gateway'e bağlansın
#   docker compose up -d --build mongo gateway frontend
#   npm run seed -- --reset
#   npm i --no-save playwright@1 && npx playwright install chromium   # bir kez
#   bash db/evidence/10-stats-mapping.sh [çıktı-klasörü]
# Çıktı klasörü verilmezse geçici klasöre yazılır. Depodakini bilerek yenilemek için:
#   bash db/evidence/10-stats-mapping.sh docs/evidence/mongo/10-stats-mapping
#
# 1) mongosh: db/aggregations/stats.mongosh.js (weeks=8, limit=10) → mongosh/stats-<uç>.json
# 2) API: 4 uç admin belirteciyle (parametresiz ve weeks=8&limit=10) → api/stats-<uç>.json
# 3) Ön yüz: /admin/stats ekranı; ön yüzün aldığı yanıtlar → ui/, ekran görüntüleri ve
#    "Tablo olarak göster" ile ekrandaki değerler → screens/
# 4) README.md: üçünün birebir aynı olduğunu gösteren tablo; fark varsa çıkış kodu 1.
# Veriyi değiştirmez. Demo admin hesabı: db/seed/README.md.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="${1:-${TMPDIR:-/tmp}/fraudshield-evidence/10-stats-mapping}"
CONTAINER="${MONGO_CONTAINER:-fraudshield-mongo}"
mkdir -p "$OUT/mongosh"

# .env source edilmez (#160): yalnız gereken anahtar metin olarak okunur.
MONGO_ADMIN_PASSWORD="${MONGO_ADMIN_PASSWORD:-$(sed -n 's/^MONGO_ADMIN_PASSWORD=//p' "$ROOT/.env" | tail -n 1 | tr -d '\r' | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'$/\1/")}"
export MONGO_ADMIN_PASSWORD

# Windows Git Bash yol dönüştürmesini kapat (03-collections.sh'deki açıklama).
export MSYS_NO_PATHCONV=1
MOUNT_SRC="$ROOT"
if MOUNT_W="$(cd "$ROOT" && pwd -W 2>/dev/null)"; then MOUNT_SRC="$MOUNT_W"; fi
SAMPLES_ABS="$(cd "$OUT/mongosh" && (pwd -W 2>/dev/null || pwd))"

if ! (cd "$ROOT" && node -e "import('playwright').catch(() => process.exit(1))"); then
  echo "playwright yok: npm i --no-save playwright@1 && npx playwright install chromium" >&2
  exit 2
fi

# Pencere: uçlar şimdiyi kullanır; mongosh da aynı dakikada koşar (NOW verilmez).
docker run --rm --network "container:$CONTAINER" -v "$MOUNT_SRC:/repo:ro" -v "$SAMPLES_ABS:/samples" \
  -e MONGO_ADMIN_PASSWORD -e REPO_DIR=/repo -e SAMPLES_DIR=/samples -e WEEKS=8 -e LIMIT=10 \
  mongo:7.0 bash -c "mongosh --quiet \"mongodb://admin:\${MONGO_ADMIN_PASSWORD}@localhost:27017/admin\" --file /repo/db/aggregations/stats.mongosh.js" \
  | tee "$OUT/mongosh/01-stats.txt"

(cd "$ROOT" && OUT="$OUT" ADMIN_PASSWORD="${ADMIN_PASSWORD:-Demo1234!}" node db/evidence/stats-mapping.mjs)
echo "kanıtlar: $OUT"

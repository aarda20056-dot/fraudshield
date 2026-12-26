#!/usr/bin/env bash
# K4-12 (#48): bütün NoSQL kanıt betiklerini sırayla çalıştırır (npm run nosql:evidence).
#
# Depo kökünden, `npm ci` yapılmışken ve .env doluyken:
#   npm run nosql:evidence                    # çıktılar docs/evidence/mongo/ altına
#   bash db/evidence/all.sh <çıktı-kökü>      # başka bir klasöre (depodaki kanıt değişmez)
#
# Temiz kurulumda baştan sona (yerel veriyi silmeden, ayrı proje adıyla):
#   docker compose down                                         # asıl yığını durdur (-v YOK, veri kalır)
#   export COMPOSE_PROJECT_NAME=fs-temiz
#   docker compose up -d --build --wait
#   npm run nosql:evidence
#   docker compose down -v                                      # yalnız fs-temiz silinir
#
# Sıra:
#  A) Yalnız mongo gerekenler: kurulum, veri modeli, koleksiyonlar, tam seed (05: seed --reset),
#     aggregation, UDF, performans, yetki testi. 08 ve 09 gateway'i yerelde 18080'de açar.
#  B) Yığın ayakta olmalı (gateway, frontend ve servisler): 10-stats-mapping (Playwright ile ekran),
#     11-api-crud (servisleri yeniden başlatır, veriyi değiştirir; bu yüzden en sonda).
# Bir adım hata verirse durur ve çıkış kodu 1 olur. 10-stats-mapping Playwright'ın Chromium'unu ister
# (`npx playwright install chromium`, bir kez); kurulu değilse adım atlanır ve sonda yazılır.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT_ROOT="${1:-$ROOT/docs/evidence/mongo}"
SAMPLES_OUT="${SAMPLES_OUT:-}"           # 06'nın örnek çıktısı; boşsa depodaki örnekler değişmez
cd "$ROOT"

PROJECT="${COMPOSE_PROJECT_NAME:-fraudshield}"
export COMPOSE_PROJECT="$PROJECT"         # 11-api-crud.sh bu adı kullanır
skipped=()

step() { # step <betik> <çıktı-klasörü> [ek argümanlar]
  local script="$1" out="$2"; shift 2
  echo
  echo "=================== $script → $out"
  bash "db/evidence/$script" "$OUT_ROOT/$out" "$@"
}

if ! docker exec "${MONGO_CONTAINER:-fraudshield-mongo}" true 2>/dev/null; then
  echo "mongo konteyneri çalışmıyor (docker compose up -d --build --wait)" >&2; exit 1
fi
echo "nosql:evidence başladı: $(date -u +%Y-%m-%dT%H:%M:%SZ), proje: $PROJECT, çıktı: $OUT_ROOT"

# A) yalnız mongo
step 01-setup.sh            01-setup
step data-model-samples.sh  02-data-model
step 03-collections.sh      03-collections
step 05-crud.sh             05-crud
step 06-aggregation.sh      06-aggregation ${SAMPLES_OUT:+"$SAMPLES_OUT"}
step 07-udf.sh              07-udf
step 08-stats-api.sh        08-stats-api
step 09-analyze-trace.sh    09-analyze-trace
step 09-api-crud.sh         09-api-crud
step 10-performance.sh      10-performance
step 11-authz.sh            11-authz

# B) yığın ayakta
if node -e "require('playwright').chromium.executablePath()" >/dev/null 2>&1 \
  && [ -f "$(node -e "process.stdout.write(require('playwright').chromium.executablePath())")" ]; then
  step 10-stats-mapping.sh  10-stats-mapping
else
  skipped+=("10-stats-mapping (Playwright Chromium yok: npx playwright install chromium)")
fi
step 11-api-crud.sh         11-authz

echo
echo "nosql:evidence bitti: $(date -u +%Y-%m-%dT%H:%M:%SZ)"
if [ "${#skipped[@]}" -gt 0 ]; then
  printf 'atlanan: %s\n' "${skipped[@]}"
fi

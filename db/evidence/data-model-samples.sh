#!/usr/bin/env bash
# K4-02 kanıtı: örnek belgeleri deneme veritabanına yükleyip dokuz modelleme biçimini sorgular.
# Depo kökünden, mongo konteyneri healthy iken: bash db/evidence/data-model-samples.sh
# Çıktı: docs/evidence/mongo/02-data-model/samples-and-patterns.txt
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="$ROOT/docs/evidence/mongo/02-data-model"
CONTAINER="${MONGO_CONTAINER:-fraudshield-mongo}"
mkdir -p "$OUT"
set -a; . "$ROOT/.env"; set +a

# Depoyu salt okunur bağlayan geçici bir mongosh konteyneri, mongo konteynerinin ağını kullanır.
docker run --rm --network "container:$CONTAINER" \
  -v "$ROOT:/repo:ro" -e SAMPLES_DIR=/repo/docs/nosql/samples/collections \
  -e MONGO_ADMIN_PASSWORD \
  mongo:7.0 bash -c 'mongosh --quiet "mongodb://admin:${MONGO_ADMIN_PASSWORD}@localhost:27017/admin" --file /repo/db/evidence/data-model-samples.mongosh.js' \
  | tee "$OUT/samples-and-patterns.txt"

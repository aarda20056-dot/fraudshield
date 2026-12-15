#!/usr/bin/env bash
# K4-02 kanıtı: örnek belgeleri deneme veritabanına yükleyip dokuz modelleme biçimini sorgular.
# Depo kökünden, mongo konteyneri healthy iken: bash db/evidence/data-model-samples.sh [çıktı-klasörü]
# Çıktı klasörü verilmezse geçici klasöre yazılır, depodaki kanıt değişmez. Depodaki kanıtı bilerek
# yenilemek için: bash db/evidence/data-model-samples.sh docs/evidence/mongo/02-data-model
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="${1:-${TMPDIR:-/tmp}/fraudshield-evidence/02-data-model}"
CONTAINER="${MONGO_CONTAINER:-fraudshield-mongo}"
mkdir -p "$OUT"
. "$ROOT/db/evidence/lib/load-env.sh"; load_env "$ROOT/.env" || exit 1

# Windows Git Bash (MSYS) "/d/...:/repo" ve "/repo/..." değerlerini Windows yoluna çevirip bozar;
# o zaman konteynerde /repo boş kalır (ENOENT). Dönüştürmeyi kapatıp bağlamaya Windows yolunu
# (D:/...) veriyoruz. Linux/macOS'ta pwd -W yoktur, ROOT olduğu gibi kullanılır.
export MSYS_NO_PATHCONV=1
MOUNT_SRC="$ROOT"
if MOUNT_W="$(cd "$ROOT" && pwd -W 2>/dev/null)"; then MOUNT_SRC="$MOUNT_W"; fi

# Depoyu salt okunur bağlayan geçici bir mongosh konteyneri, mongo konteynerinin ağını kullanır.
docker run --rm --network "container:$CONTAINER" \
  -v "$MOUNT_SRC:/repo:ro" -e SAMPLES_DIR=/repo/docs/nosql/samples/collections \
  -e MONGO_ADMIN_PASSWORD \
  mongo:7.0 bash -c 'mongosh --quiet "mongodb://admin:${MONGO_ADMIN_PASSWORD}@localhost:27017/admin" --file /repo/db/evidence/data-model-samples.mongosh.js' \
  | tee "$OUT/samples-and-patterns.txt"

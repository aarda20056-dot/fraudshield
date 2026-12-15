#!/usr/bin/env bash
# K4-03 kanıtı: 24 koleksiyon, doğrulayıcılar, indeksler, dokuz modelleme biçimi, TTL.
# Depo kökünden, mongo konteyneri healthy iken: bash db/evidence/03-collections.sh [çıktı-klasörü]
#
# 1) db/init/01-collections.js'i fraudshield'e uygular. Sıfırdan kurulumda entrypoint bunu zaten
#    çalıştırmıştır; burada tekrar çalışınca "güncellendi" yazar (betik tekrar çalıştırılabilir).
#    Daha önce kurulmuş bir veritabanına (K4-01 dönemi) şemaları getirmenin yolu da budur.
# 2) Sayım (23 + 1), 3) doğrulayıcı testi (121) ve TTL, 4) dokuz modelleme biçimi.
# 3 ve 4 deneme veritabanlarında çalışır ve sonunda onları siler.
#
# Çıktı klasörü verilmezse geçici klasöre yazılır, depodaki kanıt değişmez. Depodaki kanıtı bilerek
# yenilemek için: bash db/evidence/03-collections.sh docs/evidence/mongo/03-collections
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="${1:-${TMPDIR:-/tmp}/fraudshield-evidence/03-collections}"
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
run() { # run <betik> <çıktı-dosyası> [ek docker -e argümanları]
  local script="$1" out="$2"; shift 2
  docker run --rm --network "container:$CONTAINER" -v "$MOUNT_SRC:/repo:ro" \
    -e MONGO_ADMIN_PASSWORD -e SAMPLES_DIR=/repo/docs/nosql/samples/collections "$@" \
    mongo:7.0 bash -c "mongosh --quiet \"mongodb://admin:\${MONGO_ADMIN_PASSWORD}@localhost:27017/admin\" --file /repo/$script" \
    | tee "$OUT/$out"
}

run db/init/01-collections.js 01-apply.txt
run db/evidence/count-collections.mongosh.js 02-count-collections.txt
run db/evidence/validator-test.mongosh.js 03-validator-test.txt
run db/evidence/data-model-samples.mongosh.js 04-modeling-patterns.txt -e APPLY_SCHEMA=1
echo "kanıtlar: $OUT"

#!/usr/bin/env bash
# K4-11 kanıtı (#47): servis kullanıcılarının en az yetkiyle çalıştığı.
# Depo kökünden, mongo konteyneri healthy iken:
#   bash db/apply-users.sh                       # eski volume'da 03-roles.js'i uygular (yeni volume'da gerekmez)
#   bash db/evidence/11-authz.sh [çıktı-klasörü]
# Çıktı klasörü verilmezse geçici klasöre yazılır. Depodakini bilerek yenilemek için:
#   bash db/evidence/11-authz.sh docs/evidence/mongo/11-authz
#
# authz-test.mongosh.js konteynerin içinde `mongosh --nodb` ile çalışır; parolalar konteynerin kendi
# ortamından okunur (.env okunmaz, parola komut satırına, ekrana ya da dosyaya yazılmaz). Denemeler
# veri değiştirmez. Beklenenden farklı senaryo varsa çıkış kodu 1.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="${1:-${TMPDIR:-/tmp}/fraudshield-evidence/11-authz}"
CONTAINER="${MONGO_CONTAINER:-fraudshield-mongo}"
mkdir -p "$OUT"

if ! docker exec "$CONTAINER" true 2>/dev/null; then
  echo "konteyner çalışmıyor: $CONTAINER (docker compose up -d mongo)" >&2; exit 1
fi

# Windows Git Bash: konteyner içi yolları dönüştürme.
export MSYS_NO_PATHCONV=1
docker exec "$CONTAINER" mongosh --quiet --nodb --eval "$(cat "$ROOT/db/evidence/authz-test.mongosh.js")" \
  | tee "$OUT/01-authz-test.txt"
echo "kanıtlar: $OUT"

#!/usr/bin/env bash
# K4-12 (#48): koleksiyon başına 3 örnek belgeyi mongoexport ile dışa aktarır.
# Depo kökünden, mongo konteyneri healthy ve tam seed yüklüyken:
#   bash db/evidence/export-samples.sh [çıktı-klasörü]     # varsayılan docs/nosql/samples/export
#
# - Her koleksiyon için `mongoexport --jsonArray --limit 3 --sort {_id: 1}` (kanonik olmayan Extended JSON v2).
#   View'lar (v_users_masked) ve system.* atlanır. Boş koleksiyon boş dizi olarak yazılır.
# - Gizli alanlar dosyaya yazılmadan önce "[gizli]" yapılır: users.passwordHash, sessions.refreshTokenHash,
#   family_groups.invites[].token (export-samples-mask.mjs). Seed verisi sentetiktir (example.com e-postaları,
#   +90555… numaraları, 198.51.100.x belge IP'leri), gerçek kişi verisi içermez.
# - Sonda denetim: bcrypt özeti ($2a/$2b/$2y), maskelenmemiş token ya da example.com dışı e-posta kalırsa çıkış kodu 1.
# Parola konteynerin kendi ortamından okunur; komut satırına ya da dosyaya yazılmaz. Veriyi değiştirmez.
# collections/ altındaki elle yazılmış örnekler (testlerin baktığı) bu betikle değişmez.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
cd "$ROOT"   # node'a göreli yol verilir (Git Bash MSYS_NO_PATHCONV ile /d/... yolunu çevirmez)
OUT="${1:-docs/nosql/samples/export}"
CONTAINER="${MONGO_CONTAINER:-fraudshield-mongo}"
DB="${FS_DB_NAME:-fraudshield}"
export MSYS_NO_PATHCONV=1
mkdir -p "$OUT"

URI_EXPR='mongodb://admin:${MONGO_INITDB_ROOT_PASSWORD}@localhost:27017/'"$DB"'?authSource=admin'

names="$(docker exec "$CONTAINER" sh -c "mongosh --quiet \"$URI_EXPR\" --eval '
  db.getCollectionInfos({type: {\$in: [\"collection\", \"timeseries\"]}})
    .map((c) => c.name).filter((n) => !n.startsWith(\"system.\")).sort().join(\"\\n\")'")"

count=0
for name in $names; do
  name="${name%$'\r'}"
  docker exec "$CONTAINER" sh -c "mongoexport --quiet --uri=\"$URI_EXPR\" --collection='$name' \
    --jsonArray --limit=3 --sort='{\"_id\": 1}'" \
    | node db/evidence/export-samples-mask.mjs "$name" > "$OUT/$name.json"
  printf '%-24s %s belge\n' "$name" "$(node -e "let s='';process.stdin.on('data',(c)=>s+=c).on('end',()=>process.stdout.write(String(JSON.parse(s).length)))" < "$OUT/$name.json")"
  count=$((count + 1))
done
echo "koleksiyon: $count → $OUT"

# Denetim
leaks="$(grep -rlE '\$2[aby]\$[0-9]{2}\$|"token": *"[^[]|"(passwordHash|refreshTokenHash)": *"[^[]' "$OUT" || true)"
foreign="$(grep -rhoE '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[a-z]{2,}' "$OUT" | grep -v '@example\.com$' | sort -u || true)"
if [ -n "$leaks" ] || [ -n "$foreign" ]; then
  echo "DENETİM BAŞARISIZ" >&2
  [ -n "$leaks" ] && echo "gizli alan kalan dosyalar: $leaks" >&2
  [ -n "$foreign" ] && echo "example.com dışı e-posta: $foreign" >&2
  exit 1
fi
echo "denetim: bcrypt özeti 0, maskelenmemiş token 0, example.com dışı e-posta 0"

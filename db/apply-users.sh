#!/usr/bin/env bash
# db/init/00-users.js ve 03-roles.js'i ÇALIŞAN bir veritabanına yeniden uygular (#159, K4-11).
#
# Neden: db/init/ betikleri mongo imajının entrypoint'i tarafından yalnız mongo_data volume'u
# boşken bir kez çalıştırılır. Volume eskiyse 00-users.js'te sonradan yapılan rol değişiklikleri
# (ör. notification_rw → fs_notification) canlı veritabanına hiç ulaşmaz. down -v veriyi siler;
# bu betik veriye dokunmadan yalnız rolleri ve kullanıcıları depodaki hâle getirir.
#
# Kullanım (depo kökünden, mongo konteyneri healthy iken):
#   bash db/apply-users.sh            # önce / uygula / sonra
#   bash db/apply-users.sh --check    # yalnız kullanıcı → rol listesi, hiçbir şey değiştirmez
#
# - Konteynerin içinde, konteynerin kendi ortam değişkenleriyle çalışır (compose'un verdiği
#   MONGO_INITDB_ROOT_PASSWORD ve MONGO_*_PASSWORD). .env okunmaz, parola komut satırına,
#   ekrana ya da dosyaya yazılmaz.
# - İkisi de tekrar çalıştırılabilir: 00-users.js var olan kullanıcıda yalnız parolayı (updateUser),
#   03-roles.js özel rolleri (updateRole), maskeli görünümü (collMod) ve kullanıcı → rol atamasını
#   (revokeRolesFromUser / grantRolesToUser) depodaki hâle getirir. Parolalar konteynerin ortamındaki değerlerle yeniden yazılır. .env'deki bir
#   parolayı değiştirdiyseniz önce `docker compose up -d mongo` ile konteyneri yeniden oluşturun.
# - Konteyner adı MONGO_CONTAINER ile değiştirilebilir (varsayılan fraudshield-mongo).
set -euo pipefail

CONTAINER="${MONGO_CONTAINER:-fraudshield-mongo}"
MODE="apply"
case "${1:-}" in
  --check) MODE="check" ;;
  "") ;;
  *) echo "kullanım: bash db/apply-users.sh [--check]" >&2; exit 2 ;;
esac

if ! docker exec "$CONTAINER" true 2>/dev/null; then
  echo "konteyner çalışmıyor: $CONTAINER (docker compose up -d mongo)" >&2; exit 1
fi

# Bağlantı dizesi konteynerin içinde process.env'den kurulur; parola argv'de görünmez.
# (Betik --eval ile verilir; içinde parola yok, parola konteynerin ortamından okunur.)
read -r -d '' JS <<'EOF_JS' || true
db = connect('mongodb://admin:' + encodeURIComponent(process.env.MONGO_INITDB_ROOT_PASSWORD)
  + '@localhost:27017/admin?authSource=admin');
const fs = db.getSiblingDB('fraudshield');
const roles = (title) => {
  print(`## ${title}`);
  for (const u of fs.getUsers().users.sort((a, b) => a.user.localeCompare(b.user))) {
    print(`${u.user.padEnd(18)} ${u.roles.map((r) => `${r.role}@${r.db}`).join(', ')}`);
  }
  print('');
};
roles(process.env.APPLY_MODE === 'check' ? 'kullanıcı → rol' : 'önce');
if (process.env.APPLY_MODE !== 'check') {
  print('## uygula: /docker-entrypoint-initdb.d/00-users.js');
  load('/docker-entrypoint-initdb.d/00-users.js');
  print('');
  print('## uygula: /docker-entrypoint-initdb.d/03-roles.js');
  load('/docker-entrypoint-initdb.d/03-roles.js');
  print('');
  roles('sonra');
}
EOF_JS
docker exec -e APPLY_MODE="$MODE" "$CONTAINER" mongosh --quiet --nodb --eval "$JS"

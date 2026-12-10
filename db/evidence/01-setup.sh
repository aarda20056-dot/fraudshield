#!/usr/bin/env bash
# K4-01 kanıtı: kurulum, kullanıcılar ve auth reddi.
# Depo kökünden, mongo konteyneri healthy iken çalıştırın:
#   bash db/evidence/01-setup.sh [çıktı-klasörü]
# Çıktı klasörü verilmezse geçici bir klasöre yazılır, depodaki kanıt dosyaları değişmez.
# Depodaki kanıtı bilerek yenilemek için: bash db/evidence/01-setup.sh docs/evidence/mongo/01-setup
# Parolalar .env'den okunur, dosyalara yazılmaz.
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="${1:-${TMPDIR:-/tmp}/fraudshield-evidence/01-setup}"
CONTAINER="${MONGO_CONTAINER:-fraudshield-mongo}"
mkdir -p "$OUT"

if [ ! -f "$ROOT/.env" ]; then echo ".env yok (cp .env.example .env)"; exit 1; fi
set -a; . "$ROOT/.env"; set +a

msh() { docker exec "$CONTAINER" mongosh --quiet "$@" 2>&1; }
header() { printf '# %s\n# tarih: %s\n# komut: %s\n\n' "$1" "$(date -u +%FT%TZ)" "$2"; }

ADMIN_URI="mongodb://admin:${MONGO_ADMIN_PASSWORD}@localhost:27017/admin"
GW_URI="mongodb://gateway_rw:${MONGO_GATEWAY_PASSWORD}@localhost:27017/fraudshield?authSource=fraudshield"
AN_URI="mongodb://analyst_ro:${MONGO_ANALYST_PASSWORD}@localhost:27017/fraudshield?authSource=fraudshield"

{
  header "admin olarak bağlantı: ping, sürüm, kullanıcılar" "mongosh -u admin (authSource=admin)"
  msh "$ADMIN_URI" --eval '
    print("ping:", JSON.stringify(db.runCommand({ping: 1})));
    print("version:", db.version());
    const st = db.serverStatus();
    print("process:", st.process, "| host:", st.host);
    print("replication (standalone ise yok):", JSON.stringify(db.adminCommand({hello: 1}).setName || "standalone"));
    print("\n-- admin veritabanı kullanıcıları --");
    db.getSiblingDB("admin").getUsers().users.forEach(u => print(u.user, JSON.stringify(u.roles)));
    print("\n-- fraudshield veritabanı kullanıcıları --");
    const fu = db.getSiblingDB("fraudshield").getUsers().users;
    fu.forEach(u => print(u.user, JSON.stringify(u.roles)));
    const total = fu.length + db.getSiblingDB("admin").getUsers().users.length;
    print("\ntoplam kullanıcı:", total, total === 7 ? "(beklenen 7: OK)" : "(BEKLENEN 7 DEĞİL)");'
} > "$OUT/01-admin-ping-version-users.txt"

{
  header "gateway_rw olarak bağlantı" "mongosh mongodb://gateway_rw:***@localhost:27017/fraudshield?authSource=fraudshield"
  msh "$GW_URI" --eval '
    print("ping:", JSON.stringify(db.runCommand({ping: 1})));
    print("version:", db.version());
    print("db:", db.getName());
    print("connectionStatus:", JSON.stringify(db.runCommand({connectionStatus: 1}).authInfo));
    const r = db.k4_01_probe.insertOne({at: new Date()});
    print("yazma denemesi (readWrite):", r.acknowledged ? "OK" : "HATA");
    db.k4_01_probe.drop(); undefined;'
} > "$OUT/02-gateway-rw-connect.txt"

{
  header "auth kanıtı: kimliksiz komut, yanlış parola, salt-okur yazma" "aşağıdaki üç deneme de REDDEDİLMELİ"
  echo "## 1) Kimliksiz bağlantıda db.getCollectionNames()"
  msh "mongodb://localhost:27017/fraudshield" --eval 'try { printjson(db.getCollectionNames()); print("SONUÇ: KABUL EDİLDİ (HATA)"); } catch (e) { print("Hata:", e.codeName || "", e.message); print("SONUÇ: REDDEDİLDİ (OK)"); }'
  echo
  echo "## 2) Yanlış parolayla gateway_rw"
  WRONG="x$RANDOM$RANDOM"   # her koşuda rastgele, gerçek parolayla eşleşmez
  out=$(msh "mongodb://gateway_rw:${WRONG}@localhost:27017/fraudshield?authSource=fraudshield" --eval 'db.runCommand({ping:1})')
  echo "$out"
  if echo "$out" | grep -qi "Authentication failed"; then echo "SONUÇ: REDDEDİLDİ (OK)"; else echo "SONUÇ: BEKLENMEYEN ÇIKTI"; fi
  echo
  echo "## 3) analyst_ro (read) ile yazma denemesi"
  msh "$AN_URI" --eval 'try { db.k4_01_probe.insertOne({x: 1}); print("SONUÇ: KABUL EDİLDİ (HATA)"); } catch (e) { print("Hata:", e.codeName || "", e.message); print("SONUÇ: REDDEDİLDİ (OK)"); }'
} > "$OUT/03-auth-rejected.txt"

echo "Kanıtlar yazıldı: $OUT"; ls -1 "$OUT"

#!/usr/bin/env bash
# K4-09 / ORT-04 kanıtı: tek POST /messages/analyze çağrısının veritabanı yazma izi ve risk eşiği
# değişikliğinin en geç 60 sn içinde riskLevel'e yansıması. Depo kökünden, mongo konteyneri healthy,
# seed (K4-05) yüklü ve `npm ci` yapılmışken:
#   bash db/evidence/09-analyze-trace.sh [çıktı-klasörü]
# Depodakini bilerek yenilemek için: bash db/evidence/09-analyze-trace.sh docs/evidence/mongo/09-analyze-trace
#
# Sınıflandırıcı: gerçek ml-service yerine db/evidence/fake-classifier.mjs (aynı gRPC sözleşmesi, sabit
# yanıt: fraud, riskScore 55). Kanıtlanan şey gateway'in yazdıklarıdır, modelin doğruluğu değil.
# Entegrasyon gününde ML_SERVICE_ADDRESS=<gerçek adres> verilirse sahte sunucu başlatılmaz.
#
# DİKKAT: yerel veritabanına 1 + birkaç mesaj ekler (messages, analysis_results, daily_stats,
# risk_events, audit_logs); eşikleri 60/80'e çekip sonda 40/70'e geri alır.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="${1:-${TMPDIR:-/tmp}/fraudshield-evidence/09-analyze-trace}"
CONTAINER="${MONGO_CONTAINER:-fraudshield-mongo}"
PORT="${GATEWAY_PORT:-18081}"
FAKE_PORT="${FAKE_CLASSIFIER_PORT:-50551}"
mkdir -p "$OUT"
# Yalnız komut satırından verilen adres "gerçek servis" sayılır; .env'deki ml-service:50051 ana makineden açılmaz.
ML_ADDRESS="${ML_SERVICE_ADDRESS:-}"
. "$ROOT/db/evidence/lib/load-env.sh"; load_env "$ROOT/.env" || exit 1

export MSYS_NO_PATHCONV=1
MOUNT_SRC="$ROOT"
if MOUNT_W="$(cd "$ROOT" && pwd -W 2>/dev/null)"; then MOUNT_SRC="$MOUNT_W"; fi
OUT_ABS="$(cd "$OUT" && (pwd -W 2>/dev/null || pwd))"

WORK="$(mktemp -d)"
PIDS=()
RESTORE=""
cleanup() {
  # Betik yarıda kesilse de eşikler varsayılana döner (gateway kapanmadan önce).
  if [[ -n "$RESTORE" ]]; then settings 40 70 > /dev/null 2>&1 || true; fi
  for pid in "${PIDS[@]}"; do kill "$pid" 2>/dev/null || true; done
  rm -rf "$WORK"
}
trap cleanup EXIT

# trace <çıktı> [docker -e argümanları]: analyze-trace.mongosh.js'i admin olarak çalıştırır.
trace() {
  docker run --rm --network "container:$CONTAINER" -v "$MOUNT_SRC:/repo:ro" -e MONGO_ADMIN_PASSWORD "$@" \
    mongo:7.0 bash -c "mongosh --quiet \"mongodb://admin:\${MONGO_ADMIN_PASSWORD}@localhost:27017/admin\" --file /repo/db/evidence/analyze-trace.mongosh.js"
}

if [[ -z "$ML_ADDRESS" ]]; then
  node "$MOUNT_SRC/db/evidence/fake-classifier.mjs" "$FAKE_PORT" > "$WORK/fake.log" 2>&1 &
  PIDS+=($!)
  ML_ADDRESS="127.0.0.1:$FAKE_PORT"
  for _ in $(seq 1 50); do grep -q listening "$WORK/fake.log" && break; sleep 0.2; done
  grep -q listening "$WORK/fake.log" || { echo "HATA: sahte sınıflandırıcı açılmadı" >&2; cat "$WORK/fake.log" >&2; exit 1; }
fi

JWT_SECRET="$(node -e 'process.stdout.write(require("node:crypto").randomBytes(32).toString("hex"))')"
MONGO_URI="$(node -e 'const p=encodeURIComponent(process.env.MONGO_GATEWAY_PASSWORD);process.stdout.write(`mongodb://gateway_rw:${p}@localhost:${process.env.MONGO_PORT||27017}/fraudshield?authSource=fraudshield`)')"
export JWT_SECRET MONGO_URI
(cd "$ROOT/gateway" && NODE_ENV=development PORT="$PORT" ML_SERVICE_ADDRESS="$ML_ADDRESS" \
  LINK_CHECK_URL=http://127.0.0.1:9 NOTIFICATION_URL=http://127.0.0.1:9 LOG_LEVEL=warn node src/server.js) \
  > "$WORK/gateway.log" 2>&1 &
PIDS+=($!)
for _ in $(seq 1 50); do curl -fsS "http://127.0.0.1:$PORT/health" > /dev/null 2>&1 && break; sleep 0.2; done
ADMIN_TOKEN="$(cd "$ROOT/gateway" && NODE_ENV=development node scripts/dev-token.js --role admin)"
USER_TOKEN="$(cd "$ROOT/gateway" && NODE_ENV=development node scripts/dev-token.js --role user)"
API="http://127.0.0.1:$PORT/api/v1"

analyze() { # yanıt gövdesini yazar
  curl -sS -X POST "$API/messages/analyze" -H "Authorization: Bearer $USER_TOKEN" -H 'Content-Type: application/json' \
    -d '{"text":"Hesabınız askıya alındı, hemen bu numarayı arayın.","channel":"sms","sender":"+905551112233"}'
}
field() { node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);process.stdout.write(String(j[process.argv[1]]??""))})' "$1"; }
settings() { # settings <medium> <high>
  curl -sS -X PUT "$API/admin/settings" -H "Authorization: Bearer $ADMIN_TOKEN" -H 'Content-Type: application/json' \
    -d "{\"risk.mediumThreshold\":$1,\"risk.highThreshold\":$2}"
}

# Başlangıç eşikleri 40/70 (gateway eşikleri ilk analizde okur, önbellek henüz boş).
RESTORE=1
settings 40 70 > /dev/null

# 1) Tek analiz: önce sayaçlar, POST, sonra 4 koleksiyonun denetimi.
{
  printf '# K4-09 / ORT-04: tek POST /messages/analyze yazma izi\n# tarih: %s\n# sınıflandırıcı: %s\n\n' "$(date -u +%FT%TZ)" \
    "$([[ -n "${ML_SERVICE_ADDRESS:-}" ]] && echo "ml-service $ML_SERVICE_ADDRESS" || echo 'db/evidence/fake-classifier.mjs (fraud, 55)')"
  BEFORE="$(trace -e MODE=before)"
  echo "## POST $API/messages/analyze (kullanıcı token'ı)"
  RESP="$(analyze)"
  if [[ -z "$(echo "$RESP" | field id)" ]]; then echo "HATA: analiz yanıtı: $RESP" >&2; tail -5 "$WORK/gateway.log" >&2; exit 1; fi
  echo "$RESP" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const j=JSON.parse(s);console.log(JSON.stringify({id:j.id,label:j.label,riskScore:j.riskScore,riskLevel:j.riskLevel,modelVersion:j.modelVersion,steps:j.steps?.map(s=>s.name)}))})'
  echo
  trace -e MESSAGE_ID="$(echo "$RESP" | field id)" -e BEFORE_JSON="$BEFORE"
} | tee "$OUT/01-analyze-trace.txt"

# 2) Eşik değişikliği: 40/70 → 60/80. Aynı mesajın puanı 55: medium → low olmalı, en geç 60 sn içinde
#    (gateway eşikleri 60 sn önbellekle okur; önbellek PUT'tan önce dolduğu için en geç 60 sn).
#    Her 2 sn'de bir analiz atılır; ekrana yalnız ilk istek, her 10 sn'lik dilimin ilki ve
#    bandın değiştiği istek yazılır.
{
  printf '# K4-09 / ORT-04: eşik değişikliğinin riskLevel'"'"'e yansıması (puan 55 sabit)\n# tarih: %s\n\n' "$(date -u +%FT%TZ)"
  echo "## PUT /admin/settings {risk.mediumThreshold: 60, risk.highThreshold: 80}"
  T0=$(date +%s%3N)   # PUT'un gönderildiği an (ms)
  settings 60 80; echo; echo
  LAST=""
  N=0; SHOWN=-1
  for _ in $(seq 0 40); do
    RESP="$(analyze)"; LEVEL="$(echo "$RESP" | field riskLevel)"; LAST="$(echo "$RESP" | field id)"; N=$((N + 1))
    T=$(( ($(date +%s%3N) - T0) / 1000 ))
    if [[ "$LEVEL" == "low" || $(( T / 10 )) -ne $SHOWN ]]; then
      printf '+%3ss  POST /messages/analyze → riskScore %s, riskLevel %s\n' "$T" "$(echo "$RESP" | field riskScore)" "$LEVEL"
      SHOWN=$(( T / 10 ))
    fi
    [[ "$LEVEL" == "low" ]] && { ELAPSED_MS=$(( $(date +%s%3N) - T0 )); break; }
    sleep 2
  done
  echo "($N istek atıldı)"
  # Üst sınır: PUT'tan itibaren 60 sn önbellek + bir istek aralığı (2 sn bekleme + istek süresi).
  ELAPSED_MS=${ELAPSED_MS:-$(( $(date +%s%3N) - T0 ))}
  ELAPSED=$(awk "BEGIN{printf \"%.1f\", $ELAPSED_MS/1000}")
  if [[ "$LEVEL" == "low" && $ELAPSED_MS -le 63000 ]]; then
    echo "SONUÇ: yeni eşik ilk kez PUT'tan ${ELAPSED} sn sonraki istekte görüldü (önbellek 60 sn + en çok bir 2 sn'lik yoklama aralığı)"
  else echo "SONUÇ: HATA, ${ELAPSED} sn sonra riskLevel $LEVEL"; fi
  echo
  echo "## son mesajın izi (riskLevel yeni eşiklerle hesaplanmış olmalı)"
  trace -e MESSAGE_ID="$LAST"
  echo
  echo "## PUT /admin/settings {40, 70} (geri alındı)"
  settings 40 70; echo
  RESTORE=""
} | tee "$OUT/02-threshold-change.txt"
echo "kanıtlar: $OUT_ABS"

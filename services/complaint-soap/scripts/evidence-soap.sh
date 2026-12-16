#!/usr/bin/env bash
# K3-10 SOAP kanıt paketi: WSDL, ham zarflar ve HTTP başlıkları (SOAPAction dahil), iki Fault,
# elle ilerletmeyle durum değişimi, complaint-soap logları, /health ve demo kipi taraması.
#
# Depo kökünden, compose yığını ayaktayken (complaint-soap 8001'de, gateway 8080'de):
#   bash services/complaint-soap/scripts/evidence-soap.sh [çıktı-klasörü]
# Çıktı klasörü verilmezse geçici bir klasöre yazılır. Depodaki kanıtı yenilemek için:
#   bash services/complaint-soap/scripts/evidence-soap.sh docs/evidence/soap
#
# SoapUI koşusu isteğe bağlıdır: SOAPUI_TESTRUNNER testrunner.bat/.sh yolunu gösterirse proje
# çalışan servise karşı koşulur ve çıktısı da yazılır.
#
# Her koşu yeni bir clientReferenceNo ile iki ihbar açar (institution_complaints'e iki kayıt);
# başka veriye dokunmaz, servisleri durdurmaz ya da yeniden başlatmaz. Gizli değer okumaz.
set -uo pipefail

ROOT="$(cd "$(dirname "$0")/../../.." && pwd)"
OUT="${1:-${TMPDIR:-/tmp}/fraudshield-evidence/soap}"
SOAP_URL="${SOAP_URL:-http://localhost:8001/complaint}"
GATEWAY_URL="${GATEWAY_URL:-http://localhost:8080}"
PROJECT="${COMPOSE_PROJECT:-fraudshield}"
SOAP_CONTAINER="${PROJECT}-complaint-soap-1"
NOTIFICATION_CONTAINER="${PROJECT}-notification-1"
export MSYS_NO_PATHCONV=1   # Git Bash: konteyner içi yolları Windows yoluna çevirme
mkdir -p "$OUT"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
# Windows'taki curl /tmp/... yolunu tanımaz; Git Bash'te C:/... biçimine çevrilir.
command -v cygpath > /dev/null && TMP="$(cygpath -m "$TMP")"

RUN="k3-10-$(date -u +%Y%m%dT%H%M%SZ)"          # X-Request-Id öneki; loglar bununla süzülür
SINCE="$(date -u +%FT%TZ)"
hex24() { od -An -tx1 -N12 /dev/urandom | tr -d ' \n'; }

header() { printf '# %s\n# tarih: %s\n# komut: %s\n\n' "$1" "$(date -u +%FT%TZ)" "$2"; }

# soap_call <operasyon> <istek-dosyası> <X-Request-Id>
# İstek zarfını, curl -v başlıklarını (> istek, < yanıt) ve ham yanıt zarfını basar.
soap_call() {
  local op="$1" body="$2" rid="$3"
  echo "## İstek zarfı (curl --data-binary ile gönderilen bayt bayt)"
  cat "$body"; echo
  echo "## HTTP başlıkları (curl -v)"
  curl -sS -v -X POST "$SOAP_URL" \
    -H 'Content-Type: text/xml; charset=utf-8' \
    -H "SOAPAction: \"urn:fraudshield:complaint:v1/$op\"" \
    -H "X-Request-Id: $rid" \
    --data-binary @"$body" -o "$TMP/response.xml" \
    -w '%{http_code} %{time_total}' 2> "$TMP/trace.txt" > "$TMP/meta.txt"
  grep -E '^[<>] ' "$TMP/trace.txt" | tr -d '\r'
  echo
  echo "## Ham yanıt zarfı"
  cat "$TMP/response.xml"; echo
  echo
  read -r code secs < "$TMP/meta.txt"
  echo "## Özet: HTTP $code, süre ${secs} sn, X-Request-Id $rid"
}

# Yanıttan tek bir öğenin metnini çıkarır (ad alanı öneki ne olursa olsun).
field() { sed -nE "s#.*<([a-zA-Z0-9]+:)?$1>([^<]*)</([a-zA-Z0-9]+:)?$1>.*#\2#p" "$TMP/response.xml" | head -1; }

create_body() { # <dosya> <clientReferenceNo> <messageText> [kategori yok ise "no-category"]
  {
    printf '<?xml version="1.0" encoding="utf-8"?>\n'
    printf '<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">\n  <soap:Body>\n'
    printf '    <CreateComplaint xmlns="urn:fraudshield:complaint:v1">\n'
    printf '      <clientReferenceNo>%s</clientReferenceNo>\n' "$2"
    printf '      <reportedNumber>+905550000123</reportedNumber>\n'
    printf '      <messageText>%s</messageText>\n' "$3"
    [ "${4:-}" = "no-category" ] || printf '      <category>credential-request</category>\n'
    printf '      <reporterId>6650a0000000000000000001</reporterId>\n'
    printf '    </CreateComplaint>\n  </soap:Body>\n</soap:Envelope>\n'
  } > "$1"
}
status_body() { # <dosya> <complaintNo>
  printf '<?xml version="1.0" encoding="utf-8"?>\n<soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">\n  <soap:Body>\n    <GetComplaintStatus xmlns="urn:fraudshield:complaint:v1">\n      <complaintNo>%s</complaintNo>\n    </GetComplaintStatus>\n  </soap:Body>\n</soap:Envelope>\n' "$2" > "$1"
}

MSG='Sayın müşterimiz, hesabınız askıya alınmıştır. Şifrenizi giriniz. Acil!'
REF="$(hex24)"

# 01 WSDL ------------------------------------------------------------------------------------
{
  header "WSDL çalışan servisten (gerçek HTTP)" "curl -v \"$SOAP_URL?wsdl\""
  curl -sS -v "$SOAP_URL?wsdl" -H "X-Request-Id: $RUN-wsdl" -o "$TMP/wsdl.xml" 2> "$TMP/trace.txt"
  grep -E '^[<>] ' "$TMP/trace.txt" | tr -d '\r'
  echo
  if diff -q <(tr -d '\r' < "$TMP/wsdl.xml") <(tr -d '\r' < "$ROOT/contracts/wsdl/complaint.wsdl") > /dev/null; then
    echo "## Yayımlanan WSDL contracts/wsdl/complaint.wsdl ile bayt bayt aynı (satır sonları hariç)"
  else
    echo "## UYARI: yayımlanan WSDL contracts/wsdl/complaint.wsdl ile farklı"
  fi
  echo
  echo "## Gövde"
  cat "$TMP/wsdl.xml"
} > "$OUT/01-wsdl.txt"

# 02 CreateComplaint -------------------------------------------------------------------------
create_body "$TMP/create.xml" "$REF" "$MSG"
{
  header "CreateComplaint: yeni ihbar" "curl -v -X POST $SOAP_URL (SOAPAction CreateComplaint)"
  soap_call CreateComplaint "$TMP/create.xml" "$RUN-create"
} > "$OUT/02-create-complaint.txt"
NO="$(field complaintNo)"
echo "complaintNo: ${NO:-YOK}"

# 03 Aynı clientReferenceNo -------------------------------------------------------------------
create_body "$TMP/create2.xml" "$REF" 'Aynı referansla ikinci gönderim'
{
  header "CreateComplaint: aynı clientReferenceNo ikinci kez (yeni kayıt açılmaz)" "curl -v -X POST $SOAP_URL (SOAPAction CreateComplaint)"
  soap_call CreateComplaint "$TMP/create2.xml" "$RUN-create-retry"
  NO2="$(field complaintNo)"
  echo "## Karşılaştırma: ilk complaintNo $NO, ikinci $NO2 → $([ "$NO" = "$NO2" ] && echo 'AYNI (beklenen)' || echo 'FARKLI (HATA)')"
} > "$OUT/03-create-duplicate.txt"

# 04 GetComplaintStatus ----------------------------------------------------------------------
status_body "$TMP/status.xml" "$NO"
{
  header "GetComplaintStatus: kayıtlı numara" "curl -v -X POST $SOAP_URL (SOAPAction GetComplaintStatus)"
  soap_call GetComplaintStatus "$TMP/status.xml" "$RUN-status"
} > "$OUT/04-get-status.txt"

# 05-06 Fault --------------------------------------------------------------------------------
create_body "$TMP/invalid.xml" "$(hex24)" "$MSG" no-category
{
  header "ComplaintFault INVALID_REQUEST: category alanı eksik" "curl -v -X POST $SOAP_URL (SOAPAction CreateComplaint)"
  soap_call CreateComplaint "$TMP/invalid.xml" "$RUN-fault-invalid"
  echo "## faultcode $(field faultcode), ComplaintFault.code $(field code)"
} > "$OUT/05-fault-invalid-request.txt"

status_body "$TMP/unknown.xml" "CMP-2026-00000000"
{
  header "ComplaintFault COMPLAINT_NOT_FOUND: bilinmeyen numara" "curl -v -X POST $SOAP_URL (SOAPAction GetComplaintStatus)"
  soap_call GetComplaintStatus "$TMP/unknown.xml" "$RUN-fault-not-found"
  echo "## faultcode $(field faultcode), ComplaintFault.code $(field code)"
} > "$OUT/06-fault-not-found.txt"

# 07 Elle ilerletme --------------------------------------------------------------------------
REF2="$(hex24)"
create_body "$TMP/create3.xml" "$REF2" "$MSG"
{
  header "Elle ilerletme (scripts/advance-status.js) ve GetComplaintStatus ile durum değişimi" \
    "docker exec $SOAP_CONTAINER node scripts/advance-status.js <complaintNo> [REJECTED]"
  echo "Konteynerdeki STATUS_STEP_SECONDS: $(docker exec "$SOAP_CONTAINER" printenv STATUS_STEP_SECONDS 2>/dev/null || echo '(yok, varsayılan 60)')"
  echo "Zamanlayıcı da çalıştığından adımlar art arda, bekleme olmadan atılır; her adımın sonucu GetComplaintStatus ile okunur."
  echo
  curl -sS -X POST "$SOAP_URL" -H 'Content-Type: text/xml; charset=utf-8' \
    -H 'SOAPAction: "urn:fraudshield:complaint:v1/CreateComplaint"' -H "X-Request-Id: $RUN-advance-create" \
    --data-binary @"$TMP/create3.xml" -o "$TMP/response.xml"
  NO3="$(field complaintNo)"
  echo "## 0) Yeni ihbar: $NO3 ($(field status), receivedAt $(field receivedAt))"
  status_body "$TMP/s3.xml" "$NO3"
  step=0
  get_status() {
    step=$((step + 1))
    curl -sS -X POST "$SOAP_URL" -H 'Content-Type: text/xml; charset=utf-8' \
      -H 'SOAPAction: "urn:fraudshield:complaint:v1/GetComplaintStatus"' -H "X-Request-Id: $RUN-advance-status-$step" \
      --data-binary @"$TMP/s3.xml" -o "$TMP/response.xml"
    echo "GetComplaintStatus yanıtı:"
    cat "$TMP/response.xml"; echo
    echo "→ status $(field status), updatedAt $(field updatedAt)"
    echo
  }
  echo; get_status
  echo "## 1) \$ node scripts/advance-status.js $NO3"
  docker exec "$SOAP_CONTAINER" node scripts/advance-status.js "$NO3" 2>&1; echo "(çıkış kodu $?)"
  get_status
  echo "## 2) \$ node scripts/advance-status.js $NO3 REJECTED"
  docker exec "$SOAP_CONTAINER" node scripts/advance-status.js "$NO3" REJECTED 2>&1; echo "(çıkış kodu $?)"
  get_status
  echo "## 3) Son durumdan değişiklik reddedilir: \$ node scripts/advance-status.js $NO3"
  docker exec "$SOAP_CONTAINER" node scripts/advance-status.js "$NO3" 2>&1; echo "(çıkış kodu $?)"
} > "$OUT/07-advance-status.txt"

# 08 complaint-soap logları -------------------------------------------------------------------
sleep 1
{
  header "complaint-soap logları: bu koşunun X-Request-Id değerleri ($RUN-*)" "docker logs --since $SINCE $SOAP_CONTAINER | grep $RUN"
  echo "Bu koşu SOAP'a doğrudan gider; gateway'den geçen ihbarın logları 17-gateway-complaint-flow.txt içindedir."
  echo
  docker logs --since "$SINCE" "$SOAP_CONTAINER" 2>&1 | grep -F "$RUN" | grep -v '"level":20'
} > "$OUT/08-complaint-soap-logs.txt"

# 09 /health ---------------------------------------------------------------------------------
{
  header "Sağlık uçları" "curl $GATEWAY_URL/health; curl ${SOAP_URL%/complaint}/health; notification konteyner içinden"
  echo "## Gateway GET /health (kök)"
  curl -sS -i "$GATEWAY_URL/health" | tr -d '\r' | grep -vE '^(Date|ETag|X-Powered-By|Keep-Alive|Connection):'
  echo; echo
  echo "## complaint-soap GET /health"
  curl -sS -i "${SOAP_URL%/complaint}/health" | tr -d '\r' | grep -vE '^(Date|ETag|X-Powered-By|Keep-Alive|Connection):'
  echo; echo
  echo "## notification GET /health (port ana makineye açık değil; konteyner içinden)"
  docker exec "$NOTIFICATION_CONTAINER" node -e 'fetch("http://localhost:3002/health").then(async (r) => console.log(r.status, await r.text()))' 2>&1
} > "$OUT/09-health.txt"

# 10 Demo kipi taraması ----------------------------------------------------------------------
{
  header "SOAP yolunda sahte ya da kısa devre yol taraması" "git grep -nIiE 'mock|stub|fake|sahte' -- <SOAP yolundaki dosyalar>"
  cd "$ROOT" || exit 1
  echo "Taranan: services/complaint-soap/{src,scripts}, gateway/src/clients/complaintSoapClient.js, gateway/src/jobs/complaintStatusSync.js, gateway/src/modules/complaints"
  echo "Commit: $(git rev-parse --short HEAD 2>/dev/null)"
  echo
  git grep -nIiE 'mock|stub|fake|sahte' -- services/complaint-soap/src services/complaint-soap/scripts \
    gateway/src/clients/complaintSoapClient.js gateway/src/jobs/complaintStatusSync.js gateway/src/modules/complaints \
    ':!services/complaint-soap/scripts/evidence-soap.sh' || echo "(eşleşme yok)"
} > "$OUT/10-no-fake-path.txt"

# 11 SoapUI (isteğe bağlı) -------------------------------------------------------------------
if [ -n "${SOAPUI_TESTRUNNER:-}" ]; then
  PROJECT_XML="$ROOT/services/complaint-soap/soapui/complaint-soapui-project.xml"
  {
    header "SoapUI testrunner: proje çalışan servise karşı" "testrunner -r services/complaint-soap/soapui/complaint-soapui-project.xml"
    case "$(uname -s)" in
      MINGW*|MSYS*|CYGWIN*)
        # testrunner.bat boşluklu yolda Git Bash'ten doğrudan çağrılamıyor; PowerShell üzerinden.
        SOAPUI_PROJECT="$(cygpath -w "$PROJECT_XML")" JAVA_TOOL_OPTIONS='-Dfile.encoding=UTF-8 -Dstdout.encoding=UTF-8' \
          powershell.exe -NoProfile -Command '[Console]::OutputEncoding=[Text.Encoding]::UTF8; & $env:SOAPUI_TESTRUNNER -r $env:SOAPUI_PROJECT 2>&1 | Out-String -Width 400' ;;
      *) "$SOAPUI_TESTRUNNER" -r "$PROJECT_XML" 2>&1 ;;
    esac | tr -d '\r' | grep -E 'running step|Assertion \[|Finished running|TestCaseRunner Summary|^Total|^Time Taken|failed' \
         | sed -E 's/^[0-9:,]+ (INFO|WARN|ERROR) +\[[A-Za-z]+\] //'
  } > "$OUT/11-soapui-testrunner.txt"
fi

echo "Kanıtlar yazıldı: $OUT"; ls -1 "$OUT"

#!/usr/bin/env bash
# K2-05 evidence: the auth flow against the running compose stack, then what
# MongoDB holds (users, sessions, devices, audit_logs).
#
# From the repository root, with mongo and gateway healthy and the dev roles
# seeded (docs/api-conventions.md §12):
#   bash gateway/scripts/auth-evidence.sh [output-folder]
# Without a folder the output goes to a temporary folder, so the evidence kept
# in the repository changes only when you ask for it. Passwords and tokens are
# read from .env or generated; none of them is written to the output.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
OUT="${1:-${TMPDIR:-/tmp}/fraudshield-evidence/05-auth}"
mkdir -p "$OUT"
FILE="$OUT/auth-flow.txt"
GATEWAY="${GATEWAY_URL:-http://localhost:8080}/api/v1"
CONTAINER="${MONGO_CONTAINER:-fraudshield-mongo}"

if [[ ! -f "$ROOT/.env" ]]; then echo ".env yok (cp .env.example .env)"; exit 1; fi
MONGO_ADMIN_PASSWORD="$(grep -E '^MONGO_ADMIN_PASSWORD=' "$ROOT/.env" | cut -d= -f2-)"

EMAIL="kanit.$(date +%s)@example.com"
PASSWORD="Kanit-$(od -An -N6 -tx1 /dev/urandom | tr -d ' \n')"
NL=$'\n'

# json <field> reads one top-level field of the JSON on stdin.
json() {
  local field=$1
  node -e "let s='';process.stdin.on('data',c=>s+=c).on('end',()=>{const v=JSON.parse(s||'null')?.['$field'];console.log(v??'')})"
}

# call <method> <path> [body] [token]: prints "<status> <body>".
call() {
  local method=$1 path=$2 body=${3:-} token=${4:-} out
  out="$(curl -s -w "${NL}%{http_code}" -X "$method" "$GATEWAY$path" \
    -H 'Content-Type: application/json' -H 'User-Agent: Mozilla/5.0 (Kanit) Chrome/131.0' \
    ${token:+-H "Authorization: Bearer $token"} ${body:+--data "$body"})"
  printf '%s %s' "${out##*"$NL"}" "${out%"$NL"*}"
}

# MSYS_NO_PATHCONV keeps Git Bash on Windows from rewriting the arguments; elsewhere it does nothing.
msh() {
  local script=$1
  MSYS_NO_PATHCONV=1 docker exec "$CONTAINER" mongosh --quiet \
    "mongodb://admin:${MONGO_ADMIN_PASSWORD}@localhost:27017/fraudshield?authSource=admin" --eval "$script"
}
step() {
  local title=$1
  printf '\n## %s\n' "$title"
}
USER_Q="const u=db.users.findOne({email:'$EMAIL'});"

{
  printf '# K2-05 auth akışı ve MongoDB kayıtları\n# tarih: %s\n# kullanıcı: %s (parola çıktıya yazılmaz)\n' \
    "$(date -u +%FT%TZ)" "$EMAIL"

  step '1. Kayıt (201)'
  call POST /auth/register "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\",\"fullName\":\"Kanit Kullanici\"}"
  echo

  step '2. Aynı cihazdan iki giriş (deviceId: kanit-cihaz-1)'
  LOGIN1="$(call POST /auth/login "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\",\"deviceId\":\"kanit-cihaz-1\"}")"
  echo "1. giriş: ${LOGIN1%% *}"
  LOGIN2="$(call POST /auth/login "{\"email\":\"$EMAIL\",\"password\":\"$PASSWORD\",\"deviceId\":\"kanit-cihaz-1\"}")"
  echo "2. giriş: ${LOGIN2%% *}"
  ACCESS="$(printf '%s' "${LOGIN2#* }" | json accessToken)"
  REFRESH="$(printf '%s' "${LOGIN2#* }" | json refreshToken)"
  echo "expiresIn: $(printf '%s' "${LOGIN2#* }" | json expiresIn), refreshToken uzunluğu: ${#REFRESH}"

  step '3. Hatalı parola ve bilinmeyen e-posta (ikisi de 401 INVALID_CREDENTIALS)'
  call POST /auth/login "{\"email\":\"$EMAIL\",\"password\":\"Yanlis-Parola-1\"}"; echo
  call POST /auth/login "{\"email\":\"yok.$EMAIL\",\"password\":\"Yanlis-Parola-1\"}"; echo

  step '4. GET /users/me/devices (aynı cihazdan iki giriş: tek kayıt)'
  call GET /users/me/devices '' "$ACCESS"; echo

  step '5. user rolüyle admin ucu: GET /stats/summary (403)'
  call GET /stats/summary '' "$ACCESS"; echo

  step '6. Çıkış (204), ardından aynı yenileme belirteciyle /auth/refresh (401)'
  call POST /auth/logout "{\"refreshToken\":\"$REFRESH\"}"; echo
  call POST /auth/refresh "{\"refreshToken\":\"$REFRESH\"}"; echo

  step '7. mongosh: users (parola düz metin değil, bcrypt özeti)'
  msh "${USER_Q}printjson({_id:u._id,email:u.email,role:u.role,passwordHash:u.passwordHash.slice(0,7)+'… ('+u.passwordHash.length+' karakter)',lastLoginAt:u.lastLoginAt,preferences:u.preferences})"

  step '8. mongosh: sessions (belirtecin kendisi değil SHA-256 özeti; son geçerlilik 7 gün sonra)'
  msh "${USER_Q}db.sessions.find({userId:u._id}).forEach(s=>printjson({refreshTokenHash:s.refreshTokenHash,createdAt:s.createdAt,expiresAt:s.expiresAt,gun:(s.expiresAt-s.createdAt)/86400000,deviceId:s.deviceId}));print('oturum sayısı (2 giriş - 1 çıkış):',db.sessions.countDocuments({userId:u._id}))"

  step '9. mongosh: devices (aynı cihazdan iki giriş sonrası tek kayıt)'
  msh "${USER_Q}printjson(db.devices.find({userId:u._id},{_id:0,deviceKey:1,userAgent:1,lastSeenAt:1,createdAt:1}).toArray());print('cihaz sayısı:',db.devices.countDocuments({userId:u._id}))"

  step '10. mongosh: audit_logs (giriş denemeleri; parola ve belirteç yok)'
  msh "${USER_Q}db.audit_logs.find({\$or:[{actorId:u._id},{'details.reason':'unknown_email'}]},{_id:0,actorId:1,actorRole:1,action:1,details:1,requestId:1,at:1}).sort({at:-1}).limit(4).forEach(printjson)"
} > "$FILE" 2>&1

if grep -q -- "$PASSWORD" "$FILE" || { [[ -n "${REFRESH:-}" ]] && grep -q -- "$REFRESH" "$FILE"; }; then
  echo "HATA: çıktıda parola ya da belirteç var, dosya silindi"; rm -f "$FILE"; exit 1
fi
echo "Kanıt yazıldı: $FILE"

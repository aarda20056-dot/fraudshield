# db/evidence betikleri için .env okuyucu (#160).
# Kullanım (betiğin içinde):  . "$ROOT/db/evidence/lib/load-env.sh"; load_env "$ROOT/.env"
#
# .env dosyası Docker Compose biçimindedir, bash betiği değildir: örneğin
#   MAIL_FROM=Dolandırıcılık Kalkanı <no-reply@fraudshield.local>
# satırı bash ile `source` edilince sözdizimi hatası verir ve sonraki değişkenler yüklenmez.
# Bu işlev dosyayı çalıştırmaz; her `ANAHTAR=değer` satırını düz metin olarak okur ve dışa aktarır.
# Kurallar (Compose ile uyumlu, sade alt küme):
#   - boş satırlar ve # ile başlayan satırlar atlanır; başta `export ` varsa yok sayılır
#   - değer tek ya da çift tırnak içindeyse tırnaklar kaldırılır, içerik olduğu gibi alınır
#   - tırnaksız değerde ` #` sonrası yorum sayılır; sondaki boşluklar ve \r (Windows satır sonu) atılır
#   - ${...} genişletmesi ya da komut çalıştırma YAPILMAZ
#   - ortamda zaten tanımlı bir anahtar ezilmez (komut satırından MONGO_PORT=... verilebilsin diye)
load_env() {
  local file="$1" line key val
  if [ ! -f "$file" ]; then echo ".env yok: $file (cp .env.example .env)" >&2; return 1; fi
  while IFS= read -r line || [ -n "$line" ]; do
    line="${line%$'\r'}"
    case "$line" in ''|'#'*) continue ;; esac
    line="${line#export }"
    [[ "$line" =~ ^[[:space:]]*([A-Za-z_][A-Za-z0-9_]*)=(.*)$ ]] || continue
    key="${BASH_REMATCH[1]}"
    val="${BASH_REMATCH[2]}"
    if [[ "$val" =~ ^\"(.*)\"[[:space:]]*$ ]] || [[ "$val" =~ ^\'(.*)\'[[:space:]]*$ ]]; then
      val="${BASH_REMATCH[1]}"
    else
      val="${val%%[[:space:]]#*}"
      val="${val%"${val##*[![:space:]]}"}"
    fi
    [ -n "${!key+x}" ] && continue
    export "$key=$val"
  done < "$file"
}

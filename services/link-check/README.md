# link-check (Kişi 2)

Dahili bağlantı denetim servisi. Yalnız compose iç ağından erişilir (`http://link-check:3001`), ana makineye port açılmaz. Gateway analiz akışında mesajdaki bağlantıları buraya sorar ([`docs/decisions.md`](../../docs/decisions.md) §13, [`docs/api-conventions.md`](../../docs/api-conventions.md) §6).

## Uçlar

| Uç | Gövde | Yanıt |
|---|---|---|
| `POST /internal/link-check` | `{urls: string[]}` (1-50 adres, her biri en çok 2.048 karakter) | 200 `{results: [{url, verdict, source}]}`, istekteki sırayla; hatalı gövde 400 `VALIDATION_ERROR` |
| `GET /health` | – | 200 `{status: "ok", safeBrowsingMode: "mock" \| "live"}` |

- `verdict`: `clean` · `malicious` · `unknown`; `source`: `blacklist` · `cache` · `safe_browsing`. `source: null` yalnız gateway tarafında, link-check'e ulaşılamadığında görülür.
- Hata gövdesi gateway'inkiyle aynıdır: `{code, message, details, requestId}`.
- Gateway'in gönderdiği `X-Request-Id` korunur ve her log satırında yer alır. Loga adresin tamamı değil, yalnız alan adı yazılır.

## Kipler (`SAFE_BROWSING_MODE`)

- **`mock`** (varsayılan, K2-04): Google'a istek atılmaz. Sabit bir liste Safe Browsing'in yerine geçer: sözleşmedeki oltalama örneği `guvenli-giris.example` ve Google'ın test sitesi `testsafebrowsing.appspot.com` (alt alan adları dahil) `malicious`, diğer her adres `clean` döner; ikisinde de `source: safe_browsing`. Ayrıştırılamayan adres `unknown` olur.
- **`live`**: K2-07'de gelir (kara liste → `link_checks` önbelleği → Google Safe Browsing). O zamana kadar servis bu kipte açılmaz.

## Çalıştırma ve test

```bash
npm ci                                      # depo kökünde
npm test -w services/link-check
npm run lint -w services/link-check
docker compose up -d --build --wait link-check
```

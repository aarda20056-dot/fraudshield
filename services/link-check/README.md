# link-check (Kişi 2)

Dahili bağlantı denetim servisi. Yalnız compose iç ağından erişilir (`http://link-check:3001`), ana makineye port açılmaz. Gateway analiz akışında mesajdaki bağlantıları buraya sorar ([`docs/decisions.md`](../../docs/decisions.md) §13, [`docs/api-conventions.md`](../../docs/api-conventions.md) §6).

## Uçlar

| Uç | Gövde | Yanıt |
|---|---|---|
| `POST /internal/link-check` | `{urls: string[]}` (1-50 adres, her biri en çok 2.048 karakter) | 200 `{results: [{url, verdict, source}]}`, istekteki sırayla; hatalı gövde 400 `VALIDATION_ERROR` |
| `GET /health` | – | `{status, safeBrowsingMode, mongo}`. MongoDB denetimi başarısızsa HTTP 503 ve `mongo: down`, bağlantı yapılandırılmamışsa `mongo: null`. |

- `verdict`: `clean` · `malicious` · `unknown`; `source`: `blacklist` · `cache` · `safe_browsing`. `source: null` yalnız gateway tarafında, link-check'e ulaşılamadığında görülür.
- Hata gövdesi gateway'inkiyle aynıdır: `{code, message, details, requestId}`.
- Gateway'in gönderdiği `X-Request-Id` korunur ve her log satırında yer alır. Loga adresin tamamı değil, yalnız alan adı yazılır.

## Kipler (`SAFE_BROWSING_MODE`)

- **`mock`** (varsayılan, K2-04): Google'a istek atılmaz. Sabit bir liste Safe Browsing'in yerine geçer: sözleşmedeki oltalama örneği `guvenli-giris.example` ve Google'ın test sitesi `testsafebrowsing.appspot.com` (alt alan adları dahil) `malicious`, diğer her adres `clean` döner; ikisinde de `source: safe_browsing`. Ayrıştırılamayan adres `unknown` olur.
- **`live`** kipinde servis etkin kara listeye, ardından geçerli `link_checks` kaydına bakar. Kalan adresleri tek istekte Google'a sorar. Temiz sonuçların ömrü `LINK_CACHE_TTL_MINUTES` ile ayarlanır (varsayılan 30). Google kaynaklı zararlı sonuçlar yalnız eşleşen URL ve `cacheDuration` süresi boyunca geçerlidir. Ekip tarafından eklenen etkin `seed` kayıtları alan adı düzeyinde uygulanır. Anahtar eksikse, kota dolmuşsa veya Google'a ulaşılamıyorsa sonuç `unknown` olur.

Kartta belirtilen v4 Lookup API tek istekte 500 URL kabul eder. Servisin kendi sınırı 50'dir. Google v4'ü kullanımdan kaldırma sürecine almıştır. Günlük kota projeye göre Google Cloud Console'da görülür. API ticari olmayan kullanım içindir. [Lookup API](https://developers.google.com/safe-browsing/v4/lookup-api) · [Sürüm durumu](https://developers.google.com/safe-browsing/v4/) · [Kullanım ve süre kuralları](https://developers.google.com/safe-browsing/v4/usage-limits)

## Çalıştırma ve test

```bash
npm ci                                      # depo kökünde
npm test -w services/link-check
npm run lint -w services/link-check
docker compose up -d --build --wait link-check
```

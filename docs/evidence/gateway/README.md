# Gateway kanıtları

| Dosya | Ne gösterir |
|---|---|
| [05-auth/auth-flow.txt](05-auth/auth-flow.txt) | Kimlik doğrulama akışı |
| [08-analysis-audit-isolated.txt](08-analysis-audit-isolated.txt) | İzole MongoDB ile analiz ve audit yazım izi; alt servisler test aracıdır (K2-08) |
| [10-error-mapping/error-mapping.md](10-error-mapping/error-mapping.md) | Alt servisler durdurulunca ve dondurulunca gateway'in verdiği yanıtlar (K2-10) |
| [11-request-tracing/request-tracing.txt](11-request-tracing/request-tracing.txt) | Tek isteğin bütün servis loglarında izlenmesi ve loglarda gizli değer taraması (K2-10) |
| [12-swagger-ui/swagger-ui.png](12-swagger-ui/swagger-ui.png) | Çalışan gateway'in Swagger UI sayfası, `/api/v1/docs` (`main` 21275f9, K2-12) |
| [../safe-browsing/01-live-match.txt](../safe-browsing/01-live-match.txt) | Gerçek Google Safe Browsing eşleşmesi ve ikinci analizin kara listeden yanıtlanması (K2-10) |

K2-10 dosyalarını [integration-evidence.mjs](../../../gateway/scripts/integration-evidence.mjs) üretir; çalıştırma adımları betiğin başındadır.

15 Aralık 2026 çalıştırmasının koşulları:

- Ayrı bir Compose yığını, seed verisi, `SAFE_BROWSING_MODE=live`.
- `MODEL_BACKEND=stub`: `label`, `modelVersion` ve tetikleyiciler gerçek modelin çıktısı değildir. Risk puanını yükselten, zararlı bağlantıdır.
- Kod: `main` + K2-10 dalı + o gün henüz birleşmemiş #170 (503/504 ayrımı) ve #161 (`/health` alanları).

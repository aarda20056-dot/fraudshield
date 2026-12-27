# Demo girdisi: gateway ve bağlantı denetimi (K2-12)

ORT-07 (#67) için Kişi 2'nin girdisi. Önceden [`soa-report.md`](../soa-report.md) içindeydi; ekip içi bilgi olduğu için teslim raporundan buraya taşındı. Sahne akışı [`demo-script.md`](../demo-script.md) dosyasındadır.

1. Demo öncesinde `GET /health` çıktısında `status: ok`, `modes.modelBackend: real`, `modes.safeBrowsingMode: live` ve beş servisin de `up` olduğunu doğrula. Ön yüzü `VITE_USE_MOCKS=false` ile derle. Tarayıcıda sahte kip uyarısının görünmediğini ve ağ sekmesinde isteklerin gateway'in `/api/v1` uçlarına gittiğini kaydet.
2. M-SAFE için [`01-live-match.txt`](../evidence/safe-browsing/01-live-match.txt) dosyasındaki Google test adresli SMS'i, kanıttaki örnek gönderenle analiz et. İlk istekte bu URL için geçerli bir kara liste veya önbellek kaydı bulunmadığında `riskLevel: high`, `links[].verdict: malicious` ve `links[].source: safe_browsing` beklenir. Kayıt geçerliyken tekrarda `source: blacklist` beklenir. Teknik ayrıntıda `classify`, `link_check`, `reported_number`, `persist` ve `notify` adımlarını göster. Mesajın etiketi ve tetikleyicileri model çıktısına bağlıdır.
3. [K1-08 mesaj setindeki](../../services/ml-service/reports/demo-messages-v1.md) aşağıdaki örnekleri belirtilen gönderenleriyle kullan. Seviyeler 40/70 eşiklerine dayanır. `k108-demo-09` metnindeki adres bozuk yazılmıştır (`hxxps`, `[.]`). #261'den beri gateway bu adresi de okur, link-check'e sorar ve uyarı ekler (`main` ad2e86a ile 2026-12-27'de denendi). `notify` yüksek riskte çalışır. [Beş mesajın #261 öncesindeki Gateway çıktısı](https://github.com/aarda20056-dot/fraudshield/issues/64#issuecomment-7875136857)

| Mesaj | Beklenen etiket | riskLevel | links[].source | steps[].name |
|---|---|---|---|---|
| `k108-demo-01` | `normal` | `low` | `links=[]` | `classify`, `reported_number`, `persist` |
| `k108-demo-05` | `advertisement` | `low` | `links=[]` | `classify`, `reported_number`, `persist` |
| `k108-demo-09` | `fraud` | `high` | `safe_browsing` (`verdict: clean`, `warning` dolu); 30 dakika içinde tekrarda `cache` | `classify`, `link_check`, `reported_number`, `persist`, `notify` |
| `M-SAFE` | `fraud` (v1.0 koşusu) | `high` | İlk çağrı `safe_browsing`, tekrar `blacklist` | `classify`, `link_check`, `reported_number`, `persist`, `notify` |

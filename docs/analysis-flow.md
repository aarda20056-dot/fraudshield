# Mesaj analiz akışı

Gateway, `POST /api/v1/messages/analyze` için istemcinin kimliğini, iznini ve istek gövdesini doğrular. Ürettiği mesaj kimliğini gRPC çağrısında `message_id` olarak gönderir. Dahili HTTP istekleri `X-Request-Id` başlığını taşır.

```mermaid
sequenceDiagram
    participant UI as Vue<br/>1. İşletme alanı
    participant GW as Gateway<br/>2. İş prosesi
    participant ML as ClassifierService<br/>3. İş hizmeti
    participant LC as link-check<br/>4. Altyapı hizmetleri
    participant G as Google Safe Browsing<br/>6. Operasyonel bileşenler
    participant DB as MongoDB<br/>6. Operasyonel bileşenler
    participant N as notification<br/>4. Altyapı hizmetleri
    UI->>GW: REST POST /api/v1/messages/analyze
    GW->>ML: gRPC ClassifyMessage
    alt ML erişilemiyor
        GW-->>UI: 503 ML_UNAVAILABLE
    else Sınıflandırma başarılı
        ML-->>GW: Etiket, skor, tetikleyiciler, olasılıklar ve sürüm
        opt Bağlantı bulundu
            GW->>LC: REST POST /internal/link-check
            opt Canlı kipte kara liste ve önbellek dışında
                LC->>G: HTTPS threatMatches.find
            end
            LC-->>GW: Bağlantı kararları
        end
        opt Gönderen var
            GW->>DB: reported_numbers sorgusu
        end
        GW->>GW: Risk skoru, seviye ve öneriler
        GW->>DB: messages ve analysis_results
        GW->>DB: recordAnalysisStats (daily_stats, risk_events)
        GW->>DB: audit_logs
        opt Yüksek risk
            GW->>N: REST HIGH_RISK_DETECTED
            N-->>GW: recipientCount
        end
        GW->>DB: steps ve familyNotified
        GW-->>UI: 200 AnalysisResult
    end
```

Gateway ilk 10 benzersiz HTTP(S) bağlantısını denetler. `http://` olmadan yazılan adresler (`ptt-kargo.xyz/ode`) de bulunur ve başına `http://` eklenir. Adresin sonundaki Türkçe ek (`odeme'den`) atılır. Zararlı bağlantı varsa skor `max(model skoru, risk.highThreshold)` olur. Eşiklerin varsayılan değerleri 40 ve 70’tir. Bir numaranın daha önce ihbar edilmiş olması yalnızca önerilere uyarı ekler. Kategori, en yüksek ağırlıklı tetikleyicinin `category` alanından gelir. Tetikleyici yoksa `other` kullanılır.

### Adres kuralları

Safe Browsing yalnız bildirilmiş zararlı siteleri bilir; yeni açılmış sahte adresi ve bahis sitelerini listelemez. Bu yüzden gateway adresin kendisini de inceler (`gateway/src/modules/messages/linkRules.js`). Adres açılmaz, yalnız yazımına bakılır.

| Kural | Örnek | Skor tabanı |
|---|---|---|
| Kurum taklidi (ad + tuzak kelime, resmi adresin başa yazılması, harf yerine rakam) | `ziraatbank-guvenlik.example` | `risk.highThreshold` |
| Latin harfine benzeyen yabancı harf | Kiril `а` ile `gаrantibbva.example` | `risk.highThreshold` |
| `@` ile gizlenen gerçek adres | `garantibbva.com.tr@giris-onay.example` | `risk.highThreshold` |
| Bilinen bahis markası | `mostbet` | `risk.highThreshold` |
| Bahis sitesine benzeyen ad, yalnız kurum adı geçen adres | `yenibet.example` | `risk.mediumThreshold` |
| IP adresi, kısaltılmış bağlantı, bozuk yazım (`hxxp`, `[.]`) | `bit.ly/3abcXYZ` | `risk.mediumThreshold` |

Eşleşen bağlantıya `warning` metni eklenir; `verdict` değişmez. Kurallar skoru yalnız yükseltir. Resmi adres ve marka listeleri elle tutulur: listede olmayan bir kurumun taklidi yakalanmaz, listede eksik kalan gerçek bir adres de uyarı alabilir.

Link servisine erişilemezse bağlantılar `unknown` ve `source: null` ile döner. Yüksek riskte bildirim servisine mesaj kimliği, etiket, skor ve seviye gönderilir. Yalnızca pozitif alıcı sayısı `familyNotified` değerini doğru yapar. Yanıtın `steps` dizisi yalnız çalıştırılan adımların sürelerini içerir.

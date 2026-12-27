# Demo Senaryosu (ORT-07)

Kart: ORT-07 (#67). Sorumlu: Kişi 5; girdiler Kişi 1 (`K1-12`), Kişi 2 (`K2-12`), Kişi 3 ([`docs/demo/k3-demo.md`](demo/k3-demo.md)) ve Kişi 4 ([`db/seed/README.md`](../db/seed/README.md)).

- **Hedef süre:** 6-8 dakika (Prova 1'de ölçülüp kesinleştirilir).
- **Kural:** Tüm demo gerçek kiplerle yapılır: `MODEL_BACKEND=real`, `SAFE_BROWSING_MODE=live`, `VITE_USE_MOCKS=false`, SOAP gerçek HTTP + WSDL (`:8001`). Sorun çıkarsa `stub` / `mock` kipine geçilmez; [`demo-checklist.md`](demo-checklist.md) kurtarma adımları veya yedek video kullanılır.
- **Bağımlılık notu (`main`):** Guardian bildirim zili / `/family-alerts` ve `POST /complaints` gerçek akışı `main`'de açıktır. Mesaj seti 2026-12-27'de gerçek modelle doğrulandı.
- **Yapıştırma girdileri:** hesaplar, mesajlar ve komutlar tek dosyada: [`demo/paste-inputs.txt`](demo/paste-inputs.txt).

---

## 1. Pencereler ve Demo Hesapları

Giriş bilgileri [`db/seed/README.md`](../db/seed/README.md) ("Demo hesapları" bölümü) dosyasından alınır; sunum ekranına yazılmaz, kopyala-yapıştır yapılır:

1. **Tarayıcı 1 (Korunan + Admin geçişi için normal profil):** `demo.korunan@example.com` (`user`) girişli, `/family` sekmesinde hazır (ve yakınlaştırma `%125-150`).
2. **Tarayıcı 2 (Yakın / Koruyucu — ayrı tarayıcı profili veya gizli pencere):** `demo.yakin@example.com` (`user`) girişli, `/analyze` ekranında hazır.
3. **Mailpit (`http://localhost:8025`):** Gelen kutusu demo öncesi boş (`"Messages": 0`).
4. **Admin görünümü (Tarayıcı 1 son adımda veya 3. sekmede):** `demo.admin@example.com` (`admin`) ile `/admin/stats` hazır.
5. **Terminal:** Depo kökünde açık; Kişi 3'ün `advance-status.js` komutu yazılmış, yalnız `CMP-...` numarası eksik.

---

## 2. Örnek Yapıştırma Girdileri (Sahnede Elle Yazılmaz)

| Kod | Kullanım | `sender` | Metin | Kaynak / Durum |
|---|---|---|---|---|
| **M-SAFE** | Safe Browsing canlı zararlı bağlantı gösterimi (`riskLevel: high`, `verdict: malicious`, `source: safe_browsing` → tekrarda `blacklist`; `label`/`triggers` model çıktısına bağlıdır, bkz. `D2`) | `+905550000123` **(zorunlu — gönderensiz mesaj `D4`'te ihbar edilemez)** | `Paketiniz teslim edilemedi, adresinizi dogrulayin: http://testsafebrowsing.appspot.com/s/phishing.html` | K2-12 ([`k2-demo-input.md`](demo/k2-demo-input.md)) |
| **M1** | Gerçek ML modeli yüksek riskli `fraud` gösterimi (vurgulanan ifadeler + aile uyarısı) | `+905550000123` | `Kargonuz adres hatası nedeniyle teslim edilemedi. 24 saat içinde http://kargo-teslimat-dogrula.example/odeme adresinden 14,90 TL ödeyip adresinizi güncelleyin, aksi halde gönderiniz iade edilecektir.` | [`integration-scenario.md`](integration-scenario.md) *(2026-12-27'de gerçek modelle: `fraud`, 100, `high`)* |
| **M2 / M3** | Gerekirse soru-cevap için `advertisement` ve `normal` örnekleri | `MODAEVI` / `+905320000456` | [`integration-scenario.md`](integration-scenario.md) M2 ve M3 satırları | [`integration-scenario.md`](integration-scenario.md) *(2026-12-27'de gerçek modelle: M2 `advertisement`, 0, `low`; M3 `normal`, 0, `low`)* |

---

## 3. Adım Adım Canlı Akış (Hedef 6-8 dk)

> Aşağıdaki süreler K3-12 (`docs/demo/k3-demo.md` §2.2) ve K5 ekran adımlarına göre önerilen tahmini sürelerdir; Prova 1'de güncellenir.

| # | Süre (öneri) | Kim / Pencere | Eylem | Ekranda Beklenen ve Anlatılacak Nokta |
|---|---|---|---|---|
| **D0** | 20 sn | Terminal / Tarayıcı | İsteğe bağlı hızlı açılış (`GET /health`) | Üst çubukta **"Sahte kip etkin"** rozetinin **olmadığını** (gerçek kipler: `real`, `live`, `VITE_USE_MOCKS=false`) göster. |
| **D1** | 40 sn | Tarayıcı 1 (`Korunan`) → Mailpit → Tarayıcı 2 (`Yakın`) | `/family` ekranında aile grubu oluştur → `demo.yakin@example.com` daveti gönder → Mailpit'ten bağlantıyı aç ve Tarayıcı 2'de kabul et (`A1–A3`). | Yanıtta invite token dönmediğini, Mailpit'e Türkçe davet e-postasının düştüğünü ve Tarayıcı 2'de hesabın `guardian` olduğunu göster. |
| **D2** | 60 sn | Tarayıcı 1 (`Korunan`) | `/analyze` ekranında `sender: +905550000123` girerek **M-SAFE** (veya `K1-12` ile doğrulanan **M1**) metnini yapıştır → `Kontrol Et` tıkla → **`Teknik ayrıntı`** panelini aç (`A4`). | **M-SAFE** için kesin beklenti: `Yüksek Risk` (`riskLevel: high`), tıklanamaz link kartı (`verdict: malicious`, `source: safe_browsing`) ve `steps[]` (`classify`, `link_check`, `reported_number`, `persist`, `notify`), `modelVersion` (`combineRisk` yalnızca `riskScore`'u yüksek eşiğe çeker; `label` ve `triggers` model çıktısına bağlı kalır). `Dolandırıcılık` (`fraud`) etiketi ve vurgulanan `<mark>` ifadeleri `K1-12` gerçek model doğrulamalı **M1** girdisiyle kesin gösterilir. |
| **D3** | 40 sn | Mailpit + Tarayıcı 2 (`Yakın`) | Mailpit gelen kutusuna bak → Tarayıcı 2'de bildirim zili (en fazla 30 sn yoklama veya `/notifications` / `/family`) aç (`A5`). | Yakına giden e-posta ve `Yakınlarımın Uyarıları` kartında gizlilik gereği **"Mesaj metni paylaşılmadı"** göründüğünü vurgula. |
| **D4** | 40 sn | Tarayıcı 1 (`Korunan`) | Analiz sonucundan **`İhbar et`** onayla → ihbar detayında **`Teknik ayrıntı`** panelini aç (`A6`). | `CMP-<yıl>-<8 karakter>` (`received`), ders projesi benzetimi uyarısı ve `rawSoapEnvelope` (`CreateComplaint` ham SOAP istek/yanıt XML zarfı) gösterilir. |
| **D5** | 75 sn | Terminal + Tarayıcı 1 + Mailpit | `docker compose exec complaint-soap node scripts/advance-status.js CMP-2026-XXXXXXXX` komutunu çalıştır (`A7`); eşitleme turunu beklerken SOAP WSDL (`:8001/complaint?wsdl`), idempotency (`clientReferenceNo`) ve 60 sn durum eşitleme işini anlat (`A8`). | Tur tamamlanınca Tarayıcı 1 bildirim zilinde ve Mailpit'te "İhbarınızın durumu değişti" bildirimi + ihbar detayında `in_review` görünür. |
| **D6** | 60 sn | Admin Tarayıcı | `demo.admin@example.com` ile `/admin/stats` (ve kısaca `/admin/feedback`) aç. | Tam `seed` verisi (`50.000` mesaj) sayesinde dolu gelen dört grafik (`SummaryTiles`, `WeeklyByCategoryChart`, `TopReportedNumbersChart`, `MaliciousDomainsChart`), altlarındaki **"Kaynak: koleksiyon → pipeline → uç"** notu ve **"Tablo olarak göster"** erişilebilir tablosu gösterilir. |

---

## 4. Rol Dağılımı ve Hoca Soru Rehberi

### 4.1 Sahne Rolleri *(Prova 1 öncesi isimler kesinleştirilir)*

| Rol | Sorumlu | Görev |
|---|---|---|
| **Ekran Operatörü (Tarayıcı 1 & Admin)** | Kişi 5 | Aile kurma, analiz, `Teknik ayrıntı`, ihbar ve `/admin/stats` sunumu |
| **İkinci Profil Operatörü (Tarayıcı 2 & Mailpit)** | Kişi 3 | Mailpit'ten davet kabulü, guardian uyarısı, WSDL / `advance-status.js` terminali |
| **Anlatıcı / SOA & Gateway Soruları** | Kişi 2 *(ekiple paylaşımlı)* | 6 katman, gateway orkestrasyonu, Safe Browsing, 60 sn bekleme anlatımı |
| **Model & Veritabanı Soruları / Yedek Makine** | Kişi 1 & Kişi 4 | gRPC `ClassifierService`, pipeline / indeks / yetki soruları, ikinci dizüstünde kurulum |

### 4.2 Olası Hoca Soruları ve Kısa Yanıtlar

| Soru | Yanıtlayacak Kişi | Kısa Yanıt ve Gösterilecek Yer |
|---|---|---|
| "gRPC çağrısını göster" | Kişi 1 / Kişi 2 | Terminalde hazır `grpcurl` örneği + gateway / ml-service loglarında aynı `message_id` (`request-tracing.txt`) |
| "WSDL nerede?" | Kişi 3 | `http://localhost:8001/complaint?wsdl`, `contracts/wsdl/complaint.wsdl` ve `Teknik ayrıntı` panelindeki `rawSoapEnvelope` |
| "Bu grafiğin pipeline'ı hangisi?" | Kişi 4 | Her grafiğin altındaki `Kaynak:` notu, [`docs/nosql/stats-mapping.md`](nosql/stats-mapping.md) ve `docs/evidence/mongo/10-stats-mapping/` |
| "JWT nasıl doğrulanıyor?" | Kişi 2 / Kişi 5 | Gateway `auth` ara katmanı (HS256, 15 dk erişim, `roles` koleksiyonundan 26 izin); ön yüzde gövde tabanlı `/auth/refresh` |
| "Bu bileşen 6 katmanın hangisinde?" | Herkes | [`docs/soa-layers.md`](soa-layers.md) §1 (1: Vue, 2: Gateway orkestrasyon/eşitleme, 3: gRPC/SOAP/REST hizmetleri, 4: `link-check`/`notification`/`auth`, 5: Python & Node modülleri, 6: MongoDB/model/Mailpit/Safe Browsing/kurum benzetimi) |

---

## 5. Provalar ve Yedek Video Planı (ORT-07)

1. **Prova 1 (sunumdan 2-3 gün önce):** `ORT-05` sürüm etiketi (`v1.0-rc1` veya güncel `rc`) ile önceden derlenmiş Docker imajlarıyla çalıştırılır. `demo-checklist.md` doldurulur, süre ölçülür, aksayan noktalar issue açılır.
2. **Yedek Video (3-5 dk, sesli ya da altyazılı):** Kayıt `curl -s http://localhost:8080/health` çıktısıyla başlar (`modelBackend=real`, `safeBrowsingMode=live`, tüm servisler `up`). Ekranda kişisel veri veya gerçek parola görünmediği doğrulanır ve video bağlantısı `ORT-08` teslim paketine eklenir. **Hazır (2026-12-27):** [`delivery/yedek-demo.mp4`](delivery/yedek-demo.mp4), 3 dk 13 sn, altyazılı, sessiz. Betikle gerçek servislerde kaydedildi; ihbar eşitlemesindeki bekleme kesildi.
3. **İkinci Dizüstü Provası:** Aynı sürüm etiketi yedek bilgisayarda gerçek kiplerle bir kez tam akıştan geçirilir. Salon ağı Safe Browsing çağrısını keserse telefon internetine geçilir; internet yoksa sahte kipe dönülmez, yedek video oynatılır.
4. **Prova 2 (sunumdan 1 gün önce):** Slaytlarla (`ORT-06`) birlikte tam süreli genel prova yapılır; projeksiyon için `%125-150` yakınlaştırma ayarlanır.

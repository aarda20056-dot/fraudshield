# Sunum akışı ve konuşma metni (taslak, ORT-06)

> **Durum:** iskelet (Kişi 1, 2026-12-20; son güncelleme 2026-12-26). Slaytlar henüz yapılmadı. Bu belge, hocanın "Proje Sunum Şablonu" (pptx) gelince slaytlara aktarılacak akışı, konuşmacıları ve konuşma notlarını tutar.
>
> **Açık noktalar:**
> - **Tarih:** SOA sunumu 28.12.2026 Pazartesi, NoSQL sunumu 30.12.2026 (#65).
> - **Süre:** Belli değil. Aşağıdaki süreler **öneri**: yaklaşık 15 dakika anlatım + 6-8 dakika demo (`demo-script.md`). Süre öğrenilince sütun güncellenir.
> - **Şablon:** pptx dosyası ekipten bekleniyor; elde yalnızca PDF'i var.
> - **Konuşmacılar:** öneri. Ekip Prova 1'den önce kesinleştirir.

## 1. İlkeler

- Slayt başına **tek mesaj**, büyük punto; ayrıntı rapordadır.
- 6 katman yalnızca hocanın adlarıyla anılır (`decisions.md` §13.1).
- Slayttaki her rakam ya depodaki bir rapordan gelir (bağlantısı "Kaynak" sütununda) ya da `docs/slides/sources.md`'de kaynağından açılıp doğrulanır. Doğrulanamayan rakam slayta girmez.
- Kurum servisi her geçtiği yerde "simülasyon" diye anılır.
- Konuşma hızı dakikada yaklaşık 120-130 kelime; 1 dakikalık slayt için notlar en çok ~130 kelime.

## 2. Ortak çekirdek (iki ders)

| # | Şablon türü | Başlık | Tek mesaj | İçerik ve görsel kaynağı | Konuşmacı (öneri) | Süre (öneri) | Durum |
|---|---|---|---|---|---|---|---|
| 1 | Kapak | Dolandırıcılık Kalkanı | Proje adı, ders, ekip | — | Kişi 1 | 0:15 | Şablon bekleniyor |
| 2 | Proje organizasyonu | Ekip, iş bölümü ve araçlar | 5 kişi, kart başına dal ve PR, onaylı birleştirme | `docs/plan/`, `contributing.md`; GitHub ve Trello bağlantıları | Kişi 1 | 0:45 | Depo ve Trello panosu herkese açık (pano 2026-12-27'de denetlendi) |
| 3 | Bölüm | Problem ve hedef kitle | SMS/WhatsApp/e-posta dolandırıcılığı; yaşlı ve teknolojiyle az ilgili kullanıcılar ile yakınları | `soa-report.md` §1; varsa istatistik **yalnızca** `sources.md`'de doğrulanırsa | Kişi 1 | 1:00 | Kaynak doğrulaması bekliyor |
| 4 | Figür | Çözüm: üç adımda koruma | Mesajı yapıştır → risk puanı ve açıklama → yakına uyarı ve ihbar | `analysis-flow.md`; ekran görüntüsü (Kişi 5) | Kişi 5 | 1:00 | Görüntü bekleniyor |
| 5 | — | Canlı demo | Gerçek kiplerle uçtan uca akış | `demo-script.md` D0-D6 | Kişi 5 + Kişi 3 | 6-8 dk | ORT-07 provası bekliyor |
| 6 | Figür | Mimari: 6 katman | Her bileşen hocanın katmanlarından birinde | `docs/diagrams/soa-layers.png`, `soa-layers.md` §1 | Kişi 2 | 1:30 | Şema var |
| 7 | Figür | Bir analizin yolculuğu | `POST /messages/analyze`: REST → gRPC → hazır API → MongoDB → bildirim | `analysis-flow.md`, `soa-report.md` §2-3 | Kişi 2 | 1:00 | Şema Kişi 2'den |
| 8 | Tablo | Veri seti ve etiketleme | 5.018 Türkçe mesaj, üç sınıf, iki etiketleyici | `docs/dataset.md`, `reports/labeling-summary.md` | **Kişi 1** | 1:00 | Hazır (§4) |
| 9 | Tablo | Model ve sonuçlar | TF-IDF + Lojistik Regresyon; test macro-F1 0,905; sınırları açıkça | `reports/metrics-v1.json`, `reports/error-analysis.md` | **Kişi 1** | 1:15 | Hazır (§4) |
| 10 | Figür | Risk puanı ve açıklama | Olasılık + kalıp tetikleyicileri → 0-100 puan, 40/70 eşikleri | `reports/risk-thresholds.md`, `grpc-contract.md` | **Kişi 1** | 0:45 | Hazır (§4) |
| 11 | Tablo | Sınırlar ve gelecek | Neyi yapamıyoruz, neyi geliştirirdik | `soa-report-ml.md` "Sınırlılıklar", rapor sınırlılık bölümleri | Kişi 1 + herkes | 0:45 | Ekipten birer madde |
| 12 | Kaynakça | Kaynaklar | Doğrulanmış kaynakların tamamı | `docs/slides/sources.md` | — | 0:10 | `sources.md` yazılacak |
| 13 | — | Teşekkürler ve sorular | Depo ve pano bağlantısı tekrar | — | Kişi 1 | — | — |

## 3. Derse özel slaytlar

### 3.1 SOA sunumu (6 ve 7'den sonra)

| # | Şablon türü | Başlık | Tek mesaj | Kaynak | Konuşmacı (öneri) | Süre | Durum |
|---|---|---|---|---|---|---|---|
| S1 | Figür | gRPC: gateway ↔ ml-service | Tek `.proto` iki dili bağlar; aynı `message_id` iki tarafın logunda | `contracts/proto/classifier.proto`, `docs/evidence/grpc/` | **Kişi 1** | 1:00 | Hazır (§4) |
| S2 | Figür | SOAP: kurum ihbar servisi (simülasyon) | WSDL, `ComplaintFault`, aynı referansla tekrar | `soap-examples.md`, `docs/evidence/soap/` | Kişi 3 | 1:00 | Notlar hazır ([`k3-demo.md`](../demo/k3-demo.md) §5) |
| S3 | Tablo | REST, gRPC ve SOAP karşılaştırması | Aynı projede üç protokol, ölçülmüş farklar | [`protocol-comparison.md`](../protocol-comparison.md) §9 | Kişi 3 | 1:00 | Tablo ve notlar hazır ([`k3-demo.md`](../demo/k3-demo.md) §5) |
| S4 | Figür | Hazır API: Google Safe Browsing | Link kontrolü altyapı hizmeti olarak | `docs/evidence/safe-browsing/` | Kişi 2 | 0:45 | Kişi 2 |
| S5 | Tablo | Hata ve dayanıklılık | 503/504 ayrımı, kayıt yazılmaması, yeniden deneme | `soa-report.md` hata eşleme bölümü | Kişi 2 | 0:45 | Kişi 2 |

### 3.2 NoSQL sunumu (8'den önce)

| # | Şablon türü | Başlık | Tek mesaj | Kaynak | Konuşmacı (öneri) | Süre | Durum |
|---|---|---|---|---|---|---|---|
| N1 | Tablo | 24 koleksiyon ve modelleme biçimleri | 9 belge modelleme biçimi, her biri bir sorguyla | `nosql/report.md` §5, `nosql/data-model.md` | Kişi 4 | 1:15 | Kişi 4 |
| N2 | Figür | Aggregation pipeline ↔ grafik | Dört admin grafiği, dört pipeline | `nosql/aggregation.md`, `nosql/stats-mapping.md` | Kişi 4 + Kişi 5 | 1:00 | Kişi 4 |
| N3 | Tablo | İndeks ve explain | Önce/sonra okunan belge sayısı | `nosql/performance.md` | Kişi 4 | 0:45 | Kişi 4 |
| N4 | Tablo | Yetkilendirme | Servis başına dar yetkili kullanıcı, reddedilen işlem | `nosql/authz.md` | Kişi 4 | 0:45 | Kişi 4 |
| N5 | Tablo | ML verisi MongoDB'de | `training_samples`, `model_versions`, `user_feedback` → yeniden eğitim | `evidence/mongo/k1-09-export/`, `evidence/mongo/k1-10-retrain/` | **Kişi 1** | 0:45 | Hazır (§4) |

## 4. Kişi 1 slaytlarının konuşma notları

Rakamların hepsi depodaki raporlardan alındı; bağlantılar tablolarda.

**Slayt 8 · Veri seti ve etiketleme (~1 dk)**
> Modeli eğitmek için 5.018 Türkçe mesajlık bir veri seti kurduk. Temeli, Karasoy ve Ballı'nın 2021'de yayımladığı Türkçe SMS koleksiyonu. Bu koleksiyon yalnızca "normal" ve "spam" ayrımı yapıyordu; biz her mesajı üç sınıfa ayırdık: normal, reklam ve dolandırıcılık. Gerçek dolandırıcılık örnekleri azdı; haber ve uyarı sayfalarından kişisel bilgileri maskeleyerek 107 örnek daha topladık, böylece gerçek örnek sayısı 157 oldu. 98 yapay örneği ise yalnızca eğitimde kullandık, testte asla. Etiketlemeyi iki kişi yazılı bir kılavuza göre yaptı; mesajların çoğunu tek kişi etiketledi. İkimizin ayrı ayrı etiketlediği 50 mesajlık son ölçümde uyum yüzde 92; kappa düşük çıktı çünkü mesajların neredeyse tamamı tek sınıftaydı, bunu raporda ayrıca açıklıyoruz.

**Slayt 9 · Model ve sonuçlar (~1 dk 15 sn)**
> Model olarak TF-IDF özellikleri ve lojistik regresyon seçtik: hızlı, açıklanabilir ve bu veri boyutuna uygun. Hiç görmediği test bölmesinde macro-F1 0,905 aldı; kelime listesine dayanan ilk sürümümüz 0,63'te kalıyordu. Ama dürüst olmamız gereken bir sonuç var: dolandırıcılık mesajlarının yalnızca yüzde 71'ini yakalıyor, hedefimiz yüzde 85'ti. Kaçan 7 mesajın 6'sı eski SMS koleksiyonundan; dili reklama çok benzeyen cinsel ürün, tanışma ve ödül vaadi mesajları. Model metnin biçimine bakıyor, kılavuz ise içeriğine. Bu yüzden model tek başına karar vermiyor; bir sonraki slayttaki kalıp tetikleyicileriyle birlikte çalışıyor.

**Slayt 10 · Risk puanı ve açıklama (~45 sn)**
> Kullanıcıya etiket değil, 0-100 arası bir risk puanı gösteriyoruz. Puanı, modelin dolandırıcılık olasılığı ve veritabanındaki 70 etkin kalıptan eşleşenler belirliyor; örneğin "acil", "kart bilgilerinizi güncelleyin" gibi ifadeler. Eşleşen ifadeler ekranda işaretlenir, böylece kullanıcı neden uyarıldığını görür. 40'ın altı düşük, 40-69 orta, 70 ve üstü yüksek risk; yüksek riskte aile üyesine uyarı gider. Doğrulama bölmesinde 70 eşiğinde dolandırıcılık olmayan 716 mesajdan yalnızca 1'i yanlış alarm verdi.

**Slayt S1 · gRPC (~1 dk)**
> Model Python'da, gateway Node.js'te çalışıyor. İkisini gRPC ile bağladık: tek bir `.proto` dosyası iki dilde de aynı alanları ve etiketleri üretiyor, böylece sözleşme bozulamıyor. Her analizde gateway modele bir çağrı yapar ve 2 saniye bekler; ölçtüğümüz yanıt süresi p95'te 3,8 milisaniye. Burada grpcurl ile yapılmış gerçek bir çağrıyı ve aynı `message_id`'nin iki servisin logunda göründüğünü görüyorsunuz. Model ya da kalıplar yüklenemezse servis hiç açılmaz, gateway 503 döner ve veritabanına yarım kayıt yazılmaz.

**Slayt N5 · ML verisi MongoDB'de (~45 sn)**
> Eğitim verisi ve model sürümleri de MongoDB'de. `training_samples` koleksiyonunda 5.018 örnek, `model_versions`'da her sürümün metrikleri ve hangi sürümün etkin olduğu duruyor. Kullanıcının "bu sonuç yanlış" geri bildirimi admin onayından geçerse yeniden eğitime girer. Yeni sürüm ancak eski sürümden kötü değilse etkinleşir; denemede 10 onaylı geri bildirimle eğitilen v1.1 bu kuralı geçemedi ve v1.0 etkin kaldı.

## 5. Olası sorular (Kişi 1)

| Soru | Kısa yanıt | Gösterilecek yer |
|---|---|---|
| Neden gRPC? | İki dil arasında tek sözleşme, her analizde yapılan sık iç çağrı için ikili ve hızlı | `classifier.proto`, `soa-report.md` §3 |
| Neden derin öğrenme değil de TF-IDF? | 5 bin mesajlık veri için hızlı ve açıklanabilir, CPU'da milisaniyeler; BERTurk karşılaştırması isteğe bağlıydı ve yapılmadı | `reports/metrics-v1.json`, `dataset.md` |
| Yanlış alarm olursa? | Kullanıcı geri bildirim verir; admin onaylarsa yeniden eğitime girer. 70 eşiğinde doğrulamada 716'da 1 yanlış alarm | `risk-thresholds.md`, K1-10 kanıtı |
| Kaçırdığı dolandırıcılık? | %71 yakalama (24'te 17; az örnek, güven aralığı geniş); kaçanlar çoğunlukla eski koleksiyondaki reklam diliyle yazılmış mesajlar; kalıplar ve link kontrolü ikinci hat | `error-analysis.md` §5 |
| Model nasıl güncellenir? | `retrain.py`: onaylı geri bildirim + mevcut veri, aynı test bölmesinde karşılaştırma, terfi kuralı | `evidence/mongo/k1-10-retrain/01-retrain.txt` |
| Veri nereden, izinli mi? | Akademik Türkçe SMS koleksiyonu + kamuya açık uyarı sayfaları; kişisel bilgiler maskelendi | `dataset.md`, `sources.md` |

## 6. Ekipten beklenen girdiler

| Kimden | Ne | Ne zaman |
|---|---|---|
| Ekip | Şablon pptx dosyası ve sunum süresi | İlk iş |
| Kişi 3 | Tamam: pano herkese açık; S2-S3 notları [`k3-demo.md`](../demo/k3-demo.md) §5, protokol özet tablosu [`protocol-comparison.md`](../protocol-comparison.md) §9 | – |
| Kişi 2 | Slayt 6-7 ve S4-S5 notları; analiz akışı şeması | Prova 1'den önce |
| Kişi 4 | N1-N4 notları ve veri şeması | NoSQL sunumundan önce |
| Kişi 5 | Slayt 4 ve demo ekran görüntüleri, demo akışının son süresi | Prova 1'den önce |
| Herkes | Slayt 11 için birer sınırlılık maddesi | Prova 1'den önce |

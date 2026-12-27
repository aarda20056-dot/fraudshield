# Slayt kaynakları: SOA sunumu (ORT-06, taslak)

Sunum: `docs/delivery/SOA-sunum-taslak.pptx`, 15 slayt. Denetim: 27.12.2026, `main` d75468d. Depo dosyalarının erişim tarihi de budur. "Yalnız not" yazan sayılar slaytta değil, konuşmacı notundadır.

**Durum:** *doğrulandı* = değer kaynakta aynen var ya da yuvarlanmışı; *değiştirildi* = slayt kaynağa göre düzeltildi.

**Özet:** Bir sayı değiştirildi (slayt 5, görünüm sayısı 18 → 19). Ötekiler kaynaklarıyla tutuyor. Sunumda EGM ya da başka bir resmî istatistik yok.

## Proje ölçümleri ve sayıları

| Slayt | İddia | Kaynak | Durum |
|---|---|---|---|
| 1 | Ders, öğretim üyesi, 28 Aralık 2026 | [`instructor-answers.md`](../instructor-answers.md) | doğrulandı |
| 1 | Ekip adları ve numaraları | [`nosql/report.md`](../nosql/report.md), kapak tablosu | doğrulandı |
| 1 | Ekip görevleri | [`README.md`](../../README.md), ekip tablosu (kısaltıldı) | doğrulandı |
| 2 | Örnek mesaj: dolandırıcılık, puan 100 | Model v1.0 ve 70 etkin kalıpla yeniden çalıştırıldı (olasılık 0,96, 4 eşleşme). Mesaj uydurma | doğrulandı; depoda çıktı dosyası yok |
| 3 | Altı ders isteri | [`soa-report.md`](../soa-report.md) §10.1 | doğrulandı |
| 3 | 8 konteyner | [`docker-compose.yml`](../../docker-compose.yml) (7) ve [`docker-compose.mongo.yml`](../../db/docker-compose.mongo.yml) (1) | doğrulandı |
| 3, 5 | 35 uç | [`gateway.yaml`](../../contracts/openapi/gateway.yaml), sayıldı | doğrulandı |
| 4 | Altı katman ve adları | [`soa-layers.md`](../soa-layers.md) | doğrulandı |
| 5 | 8 gateway modülü | [`gateway/src/modules/`](../../gateway/src/modules/), sayıldı | doğrulandı |
| 5 | 19 görünüm | [`router/index.js`](../../frontend/src/router/index.js), sayıldı. 18'i panel görünümü, 1'i sonradan eklenen tanıtım sayfası | değiştirildi (18 yazıyordu) |
| 5 | MongoDB 7.0, 24 koleksiyon | [`02-count-collections.txt`](../evidence/mongo/03-collections/02-count-collections.txt) | doğrulandı |
| 6 | 26, 369, 3, 21, 27 ms; ikinci istekte 8 ms | [`10-live-analysis-steps.txt`](../evidence/gateway/10-live-analysis-steps.txt), tek deneme | doğrulandı |
| 6 | Eşikler 40 ve 70; zararlı bağlantıda en az 70 | [`decisions.md`](../decisions.md) §13.5, [`risk-thresholds.md`](../../services/ml-service/reports/risk-thresholds.md). Admin değiştirebilir, bunlar varsayılan | doğrulandı |
| 6 | Kurumu taklit eden adreste en az 70 | [`analysis-flow.md`](../analysis-flow.md#adres-kuralları), "Adres kuralları" (yüksek eşik; varsayılan 70) | doğrulandı |
| 7 | Alan adları ve numaraları | [`classifier.proto`](../../contracts/proto/classifier.proto), kısaltıldı | doğrulandı |
| 7 | p95 3,8 ms, 200 sıralı çağrı | [`demo-messages-v1.md`](../../services/ml-service/reports/demo-messages-v1.md) | doğrulandı |
| 7 | 2 saniye sınırı; 503 ve 504 | [`classifierClient.js`](../../gateway/src/clients/classifierClient.js), [`grpc-contract.md`](../grpc-contract.md) | doğrulandı |
| 8 | Sınıf tablosu; 740 test mesajı | [`error-analysis.md`](../../services/ml-service/reports/error-analysis.md) §1 | doğrulandı |
| 8 | macro-F1 0,905; kural tabanlı 0,63; hedef 0,85 | Aynı dosya, §1 | doğrulandı |
| 8, 14 | 17/24 dolandırıcılık yakalandı (%71); hedef %85 | Aynı dosya, §1 | doğrulandı |
| 8 | 716 mesajda 1 yanlış yüksek alarm | [`risk-thresholds.md`](../../services/ml-service/reports/risk-thresholds.md). **Doğrulama** bölmesi, test değil | doğrulandı |
| 8 | 6 kategori, 70 etkin kalıp | [`02-check-patterns.txt`](../evidence/grpc/02-check-patterns.txt), [`scam_patterns.json`](../../services/ml-service/patterns/scam_patterns.json) | doğrulandı |
| 8, yalnız not | 5.018 mesaj | [`dataset.md`](../dataset.md) §9 | doğrulandı |
| 8, yalnız not | Kaçan 7 mesajın 6'sı reklam diliyle yazılmış | [`error-analysis.md`](../../services/ml-service/reports/error-analysis.md) | doğrulandı |
| 9 | 5 test durumu, 39 doğrulama, 0 hata | [`11-soapui-testrunner.txt`](../evidence/soap/11-soapui-testrunner.txt) | doğrulandı |
| 9 | 60 saniyede bir durum sorma | [`complaintStatusSync.js`](../../gateway/src/jobs/complaintStatusSync.js) | doğrulandı |
| 10 | İstek 300 / 669 / 220 bayt | [`size.json`](../protocol-comparison/results/size.json), [`protocol-comparison.md`](../protocol-comparison.md) §3. gRPC değeri örnek şemadan | doğrulandı |
| 10 | Ortalama / p95: analiz 15,2 / 20,7 ms, SOAP durum sorgusu 2,4 / 3,2 ms, gRPC 3,0 / 3,5 ms (100'er çağrı) | [`protocol-comparison.md`](../protocol-comparison.md) §4.1 | doğrulandı |
| 11 | 481 ms ve 7 ms | [`01-live-match.txt`](../evidence/safe-browsing/01-live-match.txt), tek deneme | doğrulandı |
| 12 | 503, 504 ve 502; kayıtlara etkisi | [`soa-report.md`](../soa-report.md) §9.1, [`error-mapping-real.md`](../evidence/gateway/10-error-mapping/error-mapping-real.md) | doğrulandı |
| 12 | 504 iletisi: "Mesaj incelemesi zaman aşımına uğradı" | [`tr.js`](../../frontend/src/locales/tr.js), `ML_TIMEOUT` | doğrulandı |
| 13 | Ekran görüntüsü: 100 puan, üç işaretli ifade | `docs/frontend/evidence/k3-14-sonuc-light.png`, [#259](https://github.com/aarda20056-dot/fraudshield/pull/259) (Kişi 3). Aynı mesaj model v1.0 ile yeniden çalıştırıldı: puan ve ifadeler aynı | doğrulandı |
| 14 | Belirteç `localStorage`'da; ekran okuyucuyla deneme yok | [`auth.js`](../../frontend/src/stores/auth.js); `docs/demo/k5-slides.md`, [#264](https://github.com/aarda20056-dot/fraudshield/pull/264) (Kişi 5) | ilki doğrulandı, ikincisi Kişi 5'in beyanı |

Slayt 6'daki 8 ms ile slayt 11'deki 7 ms çelişmez: iki ayrı denemenin ikinci istekleridir.

## Dış kaynaklar

| Slayt | İddia | Kaynak ve bağlantı | Erişim | Durum |
|---|---|---|---|---|
| 8 (not), 15 | Eğitim verisinin temeli yayımlanmış bir Türkçe SMS koleksiyonu | Karasoy, O., Ballı, S. (2022). Spam SMS Detection for Turkish Language with Deep Text Analysis and Deep Learning Methods. *Arabian Journal for Science and Engineering*, 47(8), 9361–9377. <https://doi.org/10.1007/s13369-021-06187-1> | 26.12.2026 | Künye Crossref kaydından doğrulandı. Veri setinin lisansı belirtilmemiş; ham veri depoda yok |
| 14, 15 | Safe Browsing v4 kullanımdan kalkıyor ve ticari olmayan kullanım için | Google, Safe Browsing APIs (v4). <https://developers.google.com/safe-browsing/v4> | 26.12.2026 | doğrulandı; sayfada "deprecated" uyarısı var |
| 15 | Kaynak kod herkese açık | <https://github.com/aarda20056-dot/fraudshield> | 26.12.2026 | doğrulandı; girişsiz açılıyor |
| 15 | Proje panosu herkese açık | <https://trello.com/b/8bDoitUd> | 27.12.2026 | doğrulandı; girişsiz açılıyor |

## Açık noktalar

1. [`soa-report.md`](../soa-report.md) §2.1 (Kişi 2) hâlâ "18 görünüm" diyor; slaytta 19.
2. Slayt 2, 13 ve 14'teki ön yüz notları [#264](https://github.com/aarda20056-dot/fraudshield/pull/264)'ten; henüz birleşmedi.
3. Slayt 7'deki 3,8 ms (200 çağrı) ile slayt 10'daki 3,5 ms (100 çağrı) iki ayrı koşunun p95 değerleridir.

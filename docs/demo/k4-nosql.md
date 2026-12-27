# NoSQL sunumu ve demosu: Kişi 4 girdisi (K4-12)

Kart: K4-12 (#48). Sunum akışı ORT-06 (#66), demo ORT-07 (#67). Bu dosya N1–N4 slaytlarının konuşma notlarını ve 5 dakikalık NoSQL demo akışını tutar. Slayt numaraları [`sunum-akisi.md`](../delivery/sunum-akisi.md) §3.2'dendir. Sayılar [`nosql/report.md`](../nosql/report.md) ile aynıdır.

Metin okunmaz, anlatılır. Süreler öneridir, provada ölçülür.

## 1. Konuşma notları

### Slayt N1 · 24 koleksiyon ve modelleme biçimleri (~1 dk 15 sn)

**Tek mesaj:** Her veriyi, okunacağı biçimde sakladık.
**Ekranda:** aşağıdaki tablo. Veri şeması sorulursa rapor §3.2'deki ilişki diyagramı açılır.

| Biçim | Projedeki örnek |
|---|---|
| Gömülü (bire bir, bire çok) | `users.preferences`, `messages.links[]` |
| Referanslı (bire çok, çoka çok) | `messages` → `users`, `analysis_results` ↔ `scam_patterns` |
| Ağaç | `scam_categories` |
| Kova | `daily_stats` |
| Polimorfik | `messages`: SMS, WhatsApp, e-posta |
| Zaman serisi | `risk_events` |
| Anahtar-değer | `settings` |

> Veritabanımızda 24 koleksiyon var: 23 standart, bir de zaman serisi. İster en az beş veri modeli istiyordu, biz dokuz belge modelleme biçimi kullandık.
>
> Karar verirken hep aynı soruyu sorduk: bu veriler birlikte mi okunuyor? Bir mesajın bağlantıları mesajla birlikte okunur ve sayıları azdır, bu yüzden mesajın içine gömdük. Bir kullanıcının mesajları ise sınırsız büyür. Gömseydik 16 megabaytlık belge sınırına dayanırdık, bu yüzden referans verdik.
>
> Gömmenin ikinci yararı atomiklik. Aile daveti kabul edilirken davet kapanıyor ve üye ekleniyor. İkisi tek belgede olduğu için işlem yarıda kalamıyor.
>
> Şema esnek ama kuralsız değil. 23 standart koleksiyonun hepsinde doğrulayıcı var. Her birine geçersiz bir belge yazmayı denedik, hepsini sunucu reddetti.

**Kaynak:** rapor §3, §4, §5; [`data-model.md`](../nosql/data-model.md).

### Slayt N2 · Aggregation pipeline ↔ grafik (~1 dk)

**Tek mesaj:** Panodaki her grafiğin arkasında bir pipeline var.
**Ekranda:** yönetici panosunun görüntüsü ve aşağıdaki tablo.

| Grafik | Pipeline | Kaynak |
|---|---|---|
| Özet kutucukları | `summaryPipeline` | `daily_stats` |
| Haftalara göre kategoriler | `weeklyByCategoryPipeline` | `risk_events` |
| En çok ihbar edilen numaralar | `topReportedNumbersPipeline` | `complaints`, `reported_numbers` |
| En sık zararlı alan adları | `maliciousDomainsPipeline` | `messages.links[]` |

> İsterlerdeki kümelemeyi aggregation pipeline ile karşıladık. Panoda dört bileşen var, her birinin verisi ayrı bir pipeline'dan geliyor.
>
> Zararlı alan adlarını örnek alalım. Önce tarih ve karara göre süzüyoruz, sonra gömülü bağlantı dizisini açıyoruz, alan adına göre grupluyoruz, sıralayıp ilk onu alıyoruz.
>
> Ekrandaki değerlerin doğruluğunu üç yerde karşılaştırdık: mongosh çıktısı, API yanıtı ve tarayıcının aldığı veri. Dört bileşende de üçü birebir aynı.

**Kaynak:** rapor §8, §12; [`stats-mapping.md`](../nosql/stats-mapping.md).

### Slayt N3 · İndeks ve explain (~45 sn)

**Tek mesaj:** İndeksleri tahminle değil, ölçerek seçtik.
**Ekranda:**

| Sorgu | Okunan belge, önce | Sonra |
|---|---:|---:|
| Analiz kaydını bulma | 50.000 | 1 |
| Mesaj geçmişi, ilk 20 | 50.000 | 20 |
| Zararlı alan adları grafiği | 50.000 | 969 |
| İhbar edilen numaralar grafiği | 1.500 | 0 |

> Önce uygulamanın çalıştırdığı sorguları koddan çıkardık, sonra aynı sorguyu indeks varken ve yokken ölçtük.
>
> En önemli bulgu ilk satır. Her mesaj analizinin son adımı, indeks yokken 50 bin belgenin hepsini tarıyordu. Şimdi bir belge okuyor.
>
> Her indeks işe yaramadı. Son satırda hiç belge okunmuyor, ama 1.500 belgede süre değişmedi. İhbar listesinde denediğimiz indeks yalnız beş belge kazandırdığı için onu kurmadık, çünkü her indeks yazmayı yavaşlatır.

**Kaynak:** rapor §10; [`performance.md`](../nosql/performance.md).

### Slayt N4 · Yetkilendirme (~45 sn)

**Tek mesaj:** Her servis yalnız kendi işine yetecek kadar yetkili.
**Ekranda:**

| Kullanıcı | Yapamadığı işlem | Sonuç |
|---|---|---|
| `gateway_rw` | Denetim kaydını silmek | Hata 13 |
| `ml_service` | Mesajları okumak | Hata 13 |
| `analyst_ro` | `users` koleksiyonunu okumak | Hata 13; maskeli görünümü okur |

> Veritabanında yedi kullanıcı ve altı özel rol var. Hiçbir servis hazır `readWrite` rolünü kullanmıyor, her rolü koleksiyon koleksiyon yazdık.
>
> Amaç, bir servis ele geçirilse bile zararı sınırlamak. Örneğin gateway'in parolası çalınsa bile saldırgan denetim kayıtlarını okuyamaz ve silemez.
>
> 22 işlem denedik. 13'ünün reddedilmesini, 9'unun geçmesini bekliyorduk, hepsi beklediğimiz gibi sonuçlandı.

**Kaynak:** rapor §11; [`authz.md`](../nosql/authz.md).

## 2. NoSQL demosu (5 dakika)

### 2.1 Hazırlık

- Yığın gerçek kiplerle açık ve tam seed yüklü: [`demo-checklist.md`](../demo-checklist.md).
- Compass `fraudshield` veritabanına bağlı: [`setup.md`](../nosql/setup.md).
- Tarayıcıda iki oturum: `demo.korunan@example.com` `/analyze` ekranında, `demo.admin@example.com` `/admin/stats` ekranında.
- Bir terminalde mongosh açık. Komut parolayı konteynerin ortamından alır, ekranda görünmez:

```bash
docker exec -it fraudshield-mongo sh -c 'mongosh --quiet -u admin -p $MONGO_INITDB_ROOT_PASSWORD --authenticationDatabase admin fraudshield'
```

- İkinci terminalde model servisinin kullanıcısıyla mongosh açık:

```bash
docker exec -it fraudshield-mongo sh -c 'mongosh --quiet -u ml_service -p $MONGO_ML_SERVICE_PASSWORD --authenticationDatabase fraudshield fraudshield'
```

### 2.2 Akış

| # | Süre | Nerede | Ne yapılır | Ne söylenir |
|---|---|---|---|---|
| 1 | 40 sn | Compass | Koleksiyon listesi gösterilir | 23 standart koleksiyon ve 1 zaman serisi. `system.*` ve `v_users_masked` görünümü sayılmaz |
| 2 | 40 sn | Compass | `family_groups` içinde bir belge açılır | Üyeler ve davetler grubun içinde gömülü |
| 3 | 80 sn | Tarayıcı, mongosh | [`demo-script.md`](../demo-script.md) §2'deki **M1** analiz edilir, sonra A komutları | Tek analiz dört koleksiyona yazar: özet mesajın içinde, ayrıntı `analysis_results`'ta, sayaç `daily_stats`'ta, olay `risk_events`'te |
| 4 | 50 sn | Tarayıcı | `/admin/stats` yenilenir, bir grafiğin altındaki "Kaynak" satırı gösterilir | Koleksiyon → pipeline → uç. Az önceki analiz toplama eklendi |
| 5 | 50 sn | mongosh | B komutları | Aynı sorgu indekssiz bütün belgeleri, indeksle 1 belge okur |
| 6 | 40 sn | İkinci mongosh | C komutu | Model servisi mesajları okuyamaz, hata kodu 13 |

**A. Analizin izi**

```js
m = db.messages.find().sort({ _id: -1 }).limit(1).next()
db.analysis_results.findOne({ messageId: m._id }, { riskScore: 1, riskLevel: 1, modelVersion: 1, triggers: 1, steps: 1 })
db.daily_stats.find({}, { totals: 1 }).sort({ _id: -1 }).limit(1)
db.risk_events.find().sort({ ts: -1 }).limit(1)
```

**B. İndekssiz ve indeksle**

```js
q = { messageId: m._id }
db.analysis_results.find(q).hint({ $natural: 1 }).explain('executionStats').executionStats.totalDocsExamined
db.analysis_results.find(q).explain('executionStats').executionStats.totalDocsExamined
```

`hint({ $natural: 1 })` MongoDB'ye indeksi kullanmamasını söyler. İndeks silinmez, veri değişmez.

**C. Yetki reddi**

```js
db.messages.findOne()
```

## 3. Olası sorular

| Soru | Kısa yanıt | Gösterilecek yer |
|---|---|---|
| Neden MongoDB? | Mesajların alanları kanala göre değişiyor; analiz sonucu mesajla birlikte okunuyor | Rapor §2, §4 |
| Kümeleme cluster mı? | Hayır, aggregation pipeline. Sistem tek düğümde çalışıyor, sharding kapsam dışı | Rapor §8, §13 |
| Kullanıcı tanımlı fonksiyon nerede? | 2 `$function`, 1 `$accumulator` ve 2 kabuk fonksiyonu var. Yerleşik operatörden 3,2 kat yavaş olduğu için uçlarda kullanmadık | Rapor §9 |
| Transaction neden yok? | Tek düğümde çok belgeli transaction çalışmaz, çoğaltma kümesi gerekir. Atomik olması gereken veriyi tek belgede tuttuk | Rapor §4, §13 |
| Veriler gerçek mi? | Demo verisi yapay. Yalnız `training_samples` gerçek mesajlar içerir | Rapor §1.4 |

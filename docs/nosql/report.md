<!--
TESLİMDEN ÖNCE (bu not PDF'e girmez):
1. Kapak dolduruldu (2026-12-18).
2. §10 (performans) ve §12 (ön yüz) #167'nin, §11'deki 22 senaryo #173'ün kanıtlarına dayanır. İki PR birleşmeden o bağlantılar ve Şekil 2 açılmaz. S2, S3 ve §11.3'teki aile üyesi maddesi #154'teki uçları anlatır; #154 de birleşmiş olmalı.
3. Son kanıtlar kod dondurmadan sonra yeniden alınırsa sayıları güncelleyin. Sayılar seed'in yüklendiği güne bağlıdır (§1.4).
4. Şekil 2'de "Sahte kip etkin" rozeti var ve "Etkin Model" boş. Görüntü gerçek modelle yeniden alınınca §12 ve §13'teki ilgili cümleleri düzeltin.
-->

# Dolandırıcılık Kalkanı: MongoDB ile Belge Tabanlı Veri Yönetimi

**NoSQL Proje Raporu**

| | |
|---|---|
| Ders | YZM 3101 Veritabanı Yönetim Sistemleri |
| Öğretim elemanı | Doç. Dr. Yusuf Özçevik |
| Teslim tarihi | 27.12.2026 |
| Kaynak kod | https://github.com/aarda20056-dot/fraudshield |
| Veritabanı | MongoDB 7.0.50, tek düğüm, kimlik doğrulama açık |

| Ekip üyesi | Öğrenci no | Sorumluluk |
|---|---|---|
| Hüseyin Kocagöz | 242802022 | Veri seti, makine öğrenmesi modeli, gRPC servisi |
| Hasan Recep Müslim | 2528002095 | API geçidi (gateway) çekirdeği, bağlantı denetimi servisi |
| Ahmet Arda Öztürk | 242802057 | SOAP ihbar servisi, bildirim servisi, aile modülü |
| Erdem Murat | 242804008 | MongoDB tasarımı, istatistik, eğitim ve yönetim modülleri |
| Muhammet Mücahit Aydın | 242802055 | Vue.js ön yüzü |

## Özet

Dolandırıcılık Kalkanı, Türkçe SMS, WhatsApp ve e-posta mesajlarındaki dolandırıcılık girişimlerini tespit eden, kullanıcıyı ve ailesini uyaran bir web uygulamasıdır. Bu rapor projenin veri katmanını anlatır: verinin neden belge tabanlı bir veritabanında tutulduğunu, nasıl modellendiğini, sorgulandığını, hızlandırıldığını ve korunduğunu.

Veritabanı 24 koleksiyondan oluşur ve dokuz ayrı modelleme biçimi kullanır. Çalışmalar 50.000 mesajlık yapay veriyle sınandı. Öne çıkan sonuçlar şunlardır:

- Her mesaj analizinde çalışan bir güncellemenin 50.000 belgeyi taradığı ölçümle bulundu. İndeks eklenince okunan belge sayısı 1'e indi (§10.2).
- Günlük özet belgeleri sayesinde 8 haftalık istatistik 839 ms yerine 3 ms'de hesaplandı (§10.3).
- Aynı işi yapan kullanıcı tanımlı JavaScript fonksiyonu, yerleşik operatörden 3,2 kat yavaş çıktı. Bu yüzden uygulama uçlarında kullanılmadı (§9.3).
- Veritabanı yetkileri 22 senaryoyla sınandı. Yasak olan 13 işlemin hepsi sunucu tarafından reddedildi (§11.2).

## İsterlerin karşılanması

Raporun sırası ders isterlerinin sırasını izler. "Kanıt" sütunundaki dosyalar, komutların gerçek çıktılarıdır ve depoda bulunur.

| # | İster | Nasıl karşılandı | Bölüm | Kanıt |
|---|---|---|---|---|
| 1 | Yarı yapısal ve yapısal olmayan veri | 6 yarı yapısal, 5 yapısal olmayan veri türü | §2 | [samples-and-patterns.txt](../evidence/mongo/02-data-model/samples-and-patterns.txt) |
| 2 | En az 20 koleksiyon | 24 koleksiyon (23 standart + 1 zaman serisi) | §3 | [02-count-collections.txt](../evidence/mongo/03-collections/02-count-collections.txt) |
| 3 | En az 2 iç içe koleksiyon | 6 temel gömülü yapı | §4 | [samples-and-patterns.txt](../evidence/mongo/02-data-model/samples-and-patterns.txt) |
| 4 | En az 5 veri modeli | 9 modelleme biçimi, her biri bir sorguyla gösterildi | §5 | [04-modeling-patterns.txt](../evidence/mongo/03-collections/04-modeling-patterns.txt) |
| 5 | CRUD | 39 mongosh örneği ve aynı işlemlerin REST API üzerinden izi | §6 | [03-crud.txt](../evidence/mongo/05-crud/03-crud.txt), [01-api-crud-trace.txt](../evidence/mongo/09-api-crud/01-api-crud-trace.txt) |
| 6 | Kümeleme ve fonksiyonlar | Uygulamada kullanılan 4 ve ek 4 aggregation pipeline | §8 | [06-aggregation](../evidence/mongo/06-aggregation/01-stats.txt) |
| 7 | Kullanıcı tanımlı fonksiyon | 2 `$function`, 1 `$accumulator`, 2 kabuk fonksiyonu | §9 | [01-udf-demo.txt](../evidence/mongo/07-udf/01-udf-demo.txt) |
| 8 | Sorgu performansı | 11 performans indeksi, 12 sorguda önce/sonra ölçümü | §10 | [03-measure.txt](../evidence/mongo/10-performance/03-measure.txt) |
| 9 | Yetkilendirme | 7 veritabanı kullanıcısı, 6 özel rol, 22 senaryo | §11 | [01-authz-test.txt](../evidence/mongo/11-authz/01-authz-test.txt) |
| 10 | Ön yüz | 4 grafik, 4 uç, 4 pipeline; değerler birebir aynı | §12 | [10-stats-mapping](../evidence/mongo/10-stats-mapping/README.md) |

İsterlerdeki üç terimi şöyle yorumladık:

- **İç içe koleksiyon:** MongoDB'de bir koleksiyon başka bir koleksiyonun içine konamaz. Bunun karşılığı gömülü belge ve gömülü dizidir. Ders slaytlarındaki terim tablosu da SQL'deki iç içe tabloyu "iç içe belge" ile eşler.
- **Veri kümeleme:** Dersin hocasından aldığımız cevaba göre aggregation pipeline demektir. Sunucu kümesi (cluster) istenmemektedir.
- **Beş farklı veri modeli:** Ekip yorumumuza göre beş farklı belge modelleme biçimidir.

## 1. Giriş

### 1.1 Problem

Sahte banka, kargo ve ödül mesajları kullanıcıdan şifre, kart bilgisi ya da para ister. Uygulamada kullanıcı şüpheli mesajı yapıştırır. Sistem mesajı sınıflandırır, içindeki bağlantıları denetler ve 0 ile 100 arasında bir risk puanı verir. Yüksek riskte kullanıcının aile grubundaki yakınına bildirim gider. Kullanıcı, mesajı gönderen numarayı ihbar edebilir.

### 1.2 Veritabanının sistemdeki yeri

![Sistemin dağıtım diyagramı](../diagrams/deployment.png)

*Şekil 1. Servisler ve MongoDB. Ön yüz veritabanına doğrudan bağlanmaz. Her servis kendi veritabanı kullanıcısını kullanır.*

Bir mesaj analiz edildiğinde gateway, sonucu dört koleksiyona yazar: `messages` (mesaj ve sonuç özeti), `analysis_results` (ayrıntılı sonuç), `daily_stats` (günlük sayaç) ve `risk_events` (zaman serisi olayı). İşlem ayrıca `audit_logs`'a kaydedilir. Tek bir istekten sonra dört kaydın da oluştuğu ve iki sayacın tam olarak bir arttığı [yazma izinde](../evidence/mongo/09-analyze-trace/01-analyze-trace.txt) görülür.

### 1.3 Neden belge tabanlı veritabanı

Aynı sistem ilişkisel bir veritabanıyla da kurulabilirdi. MongoDB'yi seçmemizin nedeni verinin yapısıdır:

| Verinin özelliği | İlişkisel tabloda | MongoDB'de |
|---|---|---|
| Mesajın alanları kanala göre değişir | Çok sayıda boş sütun ya da kanal başına ayrı tablo | Tek koleksiyonda farklı alanlı belgeler |
| Mesaj; analizi ve bağlantılarıyla birlikte okunur | En az iki `JOIN` | Tek belge okuması |
| Dış servisin yanıt biçimi bize ait değildir | Metin ya da JSON sütunu | Sorgulanabilen gömülü belge |
| Her analizde sayaçlar artar | Satır güncellemesi | `$inc` ile tek belgede atomik güncelleme |

Bu tercihin bedelleri de vardır. Yabancı anahtar kısıtı yoktur, bu yüzden referans bütünlüğünü uygulama korur; biz de ayrı bir betikle denetliyoruz (§7). Kopyalanan veri, kopyaların tutarlı kalmasını uygulamanın görevi yapar. Çok belgeli işlem (transaction) tek düğümde kullanılamadığı için güncellemeleri tek belgede atomik olacak biçimde tasarladık.

### 1.4 Yöntem

- **Veri:** Ölçümler yapay (seed) veriyle yapıldı: 50.000 mesaj, 50.000 analiz sonucu, 50.000 zaman serisi olayı, 1.500 ihbar, 200 kullanıcı. Seed verisinde gerçek kişi verisi yoktur. Adlar üretilmiş, telefon numaraları ve alan adları kurgusaldır. Yalnız `training_samples` koleksiyonu gerçek mesajlar içerir; çoğu yayımlanmış bir Türkçe SMS koleksiyonundan alınmıştır [12].
- **Zaman:** Seed, kayıtları yüklendiği günden geriye doğru 180 güne yayar. Farklı günlerde alınan kanıtlarda pencereye giren kayıt sayısı bu yüzden değişir. Örneğin 8 haftalık toplam 13 Aralık'ta 15.730, 15 Aralık'ta 14.530 mesajdır.
- **Süreler:** Performans tablolarındaki süreler bir ısınma koşusundan sonraki üç ölçümün ortancasıdır. Süre donanıma bağlıdır. Bu yüzden asıl ölçüt olarak okunan belge sayısını aldık.

## 2. Yarı yapısal ve yapısal olmayan veri (İster 1)

Yarı yapısal veride alan adları bellidir ama alanların kümesi belgeden belgeye değişir. Yapısal olmayan veride içerik alanlara ayrılmamıştır.

| Veri | Koleksiyon ve alan | Sınıf | Neden |
|---|---|---|---|
| Kanala göre değişen mesaj | `messages` | Yarı yapısal | SMS'te `senderKind`, e-postada `senderDomain` bulunur |
| Safe Browsing yanıtı | `link_checks.rawResponse` | Yarı yapısal | Biçimi dış API belirler, olduğu gibi saklanır |
| Denetim ayrıntısı | `audit_logs.details` | Yarı yapısal | Her işlem farklı ayrıntı taşır |
| Bildirim yükü | `notifications.payload` | Yarı yapısal | Üç olay türünün üç farklı alan kümesi vardır |
| Model parametreleri | `model_versions.hyperparams` | Yarı yapısal | Algoritmaya göre değişir |
| Ayar değeri | `settings.value` | Yarı yapısal | Tipi anahtara bağlıdır |
| Mesaj metni | `messages.text` | Yapısal olmayan | Serbest Türkçe metin |
| Eğitim verisi | `training_samples.text` | Yapısal olmayan | Sınıflandırıcının ham girdisi |
| Eğitim içeriği | `education_contents.body` | Yapısal olmayan | Uzun Markdown metni |
| SOAP zarfı | `complaints.rawSoapEnvelope` | Yapısal olmayan | XML, ayrıştırılmadan dize olarak saklanır |
| Kuruma giden ihbar metni | `institution_complaints.messageText` | Yapısal olmayan | Serbest metin |

Aşağıdaki iki belge aynı koleksiyondadır. Ortak alanlar kısaltıldı:

```js
// SMS
{ channel: 'sms', sender: '+905550000123', senderKind: 'phone', countryCode: 'TR', text: 'Sayın müşterimiz...' }
// E-posta
{ channel: 'email', sender: 'kargo@hizli-teslimat.test', senderDomain: 'hizli-teslimat.test', text: 'Gönderiniz teslim edilemedi...' }
```

## 3. Koleksiyonlar (İster 2)

Veritabanında 23 standart koleksiyon ve 1 zaman serisi koleksiyonu vardır. MongoDB'nin kendi açtığı `system.*` koleksiyonları ve görünümler sayıya katılmadı.

| Alan | Koleksiyonlar | Ne tutar |
|---|---|---|
| Kullanıcı ve oturum | `users`, `roles`, `devices`, `sessions` | Hesaplar, izin listeleri, cihazlar, süreli oturumlar |
| Aile | `family_groups` | Grup, üyeler ve davetler |
| Mesaj ve analiz | `messages`, `analysis_results`, `user_feedback` | Mesaj, ayrıntılı sonuç, "bu sonuç yanlış" bildirimleri |
| Bağlantı denetimi | `link_checks`, `blacklisted_domains` | Denetim önbelleği, kara liste |
| Dolandırıcılık bilgisi | `scam_categories`, `scam_patterns` | Kategori ağacı, tetikleyici kalıplar |
| İhbar | `complaints`, `institution_complaints`, `reported_numbers` | Kullanıcının ihbarı, kurumun kaydı, numara sayacı |
| Bildirim | `notifications`, `notification_templates` | Gönderilen bildirimler, metin şablonları |
| Yapay zekâ | `training_samples`, `model_versions` | Eğitim verisi, model sürümleri |
| İstatistik | `daily_stats`, `risk_events` | Günlük özet, zaman serisi |
| Yönetim | `audit_logs`, `education_contents`, `settings` | Denetim izi, eğitim içeriği, ayarlar |

Her koleksiyonun alanları, örnek belgesi ve tasarım gerekçesi [data-model.md](data-model.md) §2'dedir. Hangi servisin hangi koleksiyonu yazıp okuduğu Ek C'dedir.

### 3.1 Şema doğrulama

Belge veritabanı şemayı zorunlu tutmaz, ama bu şemasız çalışmak gerektiği anlamına gelmez. 23 standart koleksiyonun hepsinde `$jsonSchema` doğrulayıcısı vardır. Zorunlu alanları, veri tiplerini ve izin verilen değerleri sunucu denetler.

Her koleksiyona bir geçerli, bir geçersiz belge yazıldı. 23 koleksiyonun 23'ünde geçerli belge kabul, geçersiz belge 121 koduyla (`DocumentValidationFailure`) reddedildi:

```text
✓ messages   geçerli: kabul | geçersiz (analysis.riskScore 0-100 dışında): red 121
✓ users      geçerli: kabul | geçersiz (role sözlük dışı): red 121
channel: 'telegram'  → red 121 → channel: enum (value was not found in enum)
```

**Sınır:** MongoDB 7.0 zaman serisi koleksiyonunda doğrulayıcıya izin vermez (`'timeseries' is not allowed with 'validator'`). Bu yüzden `risk_events` alanlarını yazan kod denetler.

Kanıt: [03-validator-test.txt](../evidence/mongo/03-collections/03-validator-test.txt)

### 3.2 İlişkiler

```mermaid
erDiagram
    users ||--o{ messages : "userId"
    users ||--o{ devices : "userId"
    users ||--o{ sessions : "userId"
    devices ||--o{ sessions : "deviceId"
    users ||--o{ family_groups : "ownerId / members[].userId"
    users ||--o{ complaints : "userId"
    users ||--o{ notifications : "userId"
    users ||--o{ user_feedback : "userId"
    users ||--o{ audit_logs : "actorId"
    roles ||--o{ users : "name = role"
    messages ||--|| analysis_results : "messageId"
    messages ||--o| complaints : "messageId"
    messages ||--o{ user_feedback : "messageId"
    analysis_results }o--o{ scam_patterns : "matchedPatternIds[]"
    scam_categories ||--o{ scam_categories : "parentId"
    scam_categories ||--o{ scam_patterns : "slug = categorySlug"
    scam_categories ||--o{ education_contents : "slug = categorySlug"
    complaints ||--|| institution_complaints : "complaintNo"
    complaints }o--|| reported_numbers : "reportedNumber = number"
    notification_templates ||--o{ notifications : "eventType + channel"
    model_versions ||--o{ analysis_results : "version = modelVersion"
    model_versions ||--o{ user_feedback : "version = usedInModelVersion"
    training_samples }o--o| user_feedback : "feedbackId"
```

Beş koleksiyon diyagramda yoktur, çünkü başka bir koleksiyona kimlik alanıyla bağlanmaz: `link_checks` ve `blacklisted_domains` adres üzerinden eşleşir, `daily_stats` ve `risk_events` analizlerden türetilir, `settings` ise bağımsızdır.

## 4. İç içe yapılar (İster 3)

| Gömülü yapı | Tür | İçerik |
|---|---|---|
| `users.preferences` | Belge (iki düzeyli) | Bildirim ve paylaşım tercihleri |
| `messages.analysis` | Belge | Etiket, risk puanı, risk düzeyi, model sürümü |
| `messages.links[]` | Belge dizisi | Adres, karar, kararın kaynağı |
| `family_groups.members[]` | Belge dizisi | Üye, rolü, katılma zamanı |
| `family_groups.invites[]` | Belge dizisi | E-posta, belirteç, son kullanma zamanı |
| `complaints.statusHistory[]` | Belge dizisi | İhbarın geçtiği durumlar ve zamanları |
| `model_versions.metrics.perClass[]` | Belge dizisi | Sınıf başına kesinlik, duyarlılık ve F1 |

Başka gömülü yapılar da vardır: `analysis_results.triggers[]` ve `steps[]`, `daily_stats.totals` ve `hourly`.

```js
// family_groups: grup, üyeleri ve davetleriyle tek belgededir
{
  name: 'Demir Ailesi',
  ownerId: ObjectId('6650a0000000000000000001'),
  members: [
    { userId: ObjectId('6650a0000000000000000001'), role: 'protected', joinedAt: ISODate('2026-12-01T18:00:00Z') },
    { userId: ObjectId('6650a0000000000000000002'), role: 'guardian',  joinedAt: ISODate('2026-12-01T18:20:00Z') }
  ],
  invites: [
    { email: 'zeynep.demo@example.com', role: 'guardian', expiresAt: ISODate('2026-12-12T09:00:00Z'), acceptedAt: null }
  ]
}
```

Gömmenin buradaki asıl yararı atomikliktir. Davet kabul edilirken davet kapanır ve üye eklenir. İkisi aynı belgede olduğu için tek `updateOne` yeter; işlem yarıda kalıp "davet kapandı ama üye eklenmedi" durumu oluşamaz.

### 4.1 Gömme mi, referans mı

Her ilişkide şu sorulara baktık: Veriler birlikte mi okunuyor? Dizi sınırlı mı? Alt veri bağımsız mı değişiyor? 16 MB'lık belge sınırı tehlikede mi?

| İlişki | Karar | Gerekçe |
|---|---|---|
| Mesaj ve bağlantıları | Gömülü | Birlikte yazılır ve okunur, dizi küçüktür |
| Grup ve üyeleri | Gömülü | Bir ailede birkaç kişi olur, güncelleme atomik kalır |
| Kullanıcı ve mesajları | Referans | Mesaj sayısı sınırsızdır, gömülürse 16 MB sınırına dayanır |
| Mesaj ve analizi | İkisi birden | Liste ekranı için özet gömülü, ağır ayrıntı ayrı koleksiyonda |
| Analiz ve kalıplar | Referans dizisi | Bir kalıp binlerce analizde geçer |
| Geri bildirim ve mesaj metni | Referans ve kopya | Model servisinin `messages` koleksiyonuna erişim yetkisi yoktur |

## 5. Modelleme biçimleri (İster 4)

İster en az beş model istiyor, projede dokuz biçim var. Her biri çalışan bir sorguyla gösterildi.

| # | Biçim | Örnek | Neden bu biçim | Gösteren sorgu |
|---|---|---|---|---|
| 1 | Bire bir gömülü | `users.preferences` | Her zaman kullanıcıyla okunur | `find({'preferences.notifications.inApp': true})` |
| 2 | Bire çok gömülü | `messages.links[]` | Sınırlı sayıda alt kayıt | `find({links: {$elemMatch: {verdict: 'malicious'}}})` |
| 3 | Bire çok referanslı | `messages` ve `users` | Sınırsız sayıda alt kayıt | `$lookup` ile `userId` |
| 4 | Çoka çok | `analysis_results.matchedPatternIds[]` ve `scam_patterns` | İki taraf da bağımsızdır | Dizi alanı üzerinden `$lookup` |
| 5 | Ağaç | `scam_categories` | Kategorilerin alt kategorileri vardır | `find({ancestors: 'phishing'})` ve `$graphLookup` |
| 6 | Kova (bucket) | `daily_stats` | Özet yazılırken hesaplanır | `updateOne(..., {$inc: {...}}, {upsert: true})` |
| 7 | Polimorfik | `messages` | Üç kanal birlikte listelenir | Kanala göre değişen alanlar, `$objectToArray` |
| 8 | Zaman serisi | `risk_events` | Olaylar zamana göre sorgulanır | `getCollectionInfos` sonucu `type: 'timeseries'` |
| 9 | Anahtar-değer | `settings` | Ayar, anahtarıyla okunur | `find({_id: {$in: ['risk.mediumThreshold', ...]}})` |

Ağaç biçiminde iki yöntem birlikte kullanıldı. `parentId` ile `$graphLookup` ağacı gezer. `ancestors[]` dizisi ise bütün alt ağacı tek basit sorguda getirir.

Kanıt: [samples-and-patterns.txt](../evidence/mongo/02-data-model/samples-and-patterns.txt) (örnek belgelerle), [04-modeling-patterns.txt](../evidence/mongo/03-collections/04-modeling-patterns.txt) (şema doğrulamalı koleksiyonlarda)

## 6. CRUD işlemleri (İster 5)

### 6.1 mongosh ile

39 örnek çalıştırıldı: 9 ekleme, 12 okuma, 10 güncelleme, 8 silme. Her örnekte sonuç, değişiklik yapanlarda önceki ve sonraki belge de kaydedildi. Betik bitince kendi eklediği kayıtları siler.

| İşlem | Gösterilen yöntemler |
|---|---|
| Ekleme | `insertOne`, `insertMany`, benzersiz indeks ihlali (`E11000`) |
| Okuma | Projeksiyon, `$in`, `$gte`, `$regex`, `$elemMatch`, `distinct`, `countDocuments`, sıralama ve sayfalama |
| Güncelleme | `$set`, `$inc`, `$push`, `arrayFilters`, `upsert` ve `$setOnInsert`, `bulkWrite`, `findOneAndUpdate` |
| Silme | `deleteOne`, süzgeçli `deleteMany`, `$pull`, bağlı kayıtlarla sıralı silme |

Üç örnek, belge modelinin sağladıklarını gösterir:

```js
// Aile daveti kabulü: davet kapanır, üye eklenir. Tek belge olduğu için atomiktir.
db.family_groups.updateOne(
  { _id, invites: { $elemMatch: { token, acceptedAt: null } } },
  { $set: { 'invites.$[i].acceptedAt': now }, $push: { members: { userId, role: 'guardian', joinedAt: now } } },
  { arrayFilters: [{ 'i.token': token }] });

// Numara ilk kez ihbar ediliyorsa kayıt açılır, varsa sayaç artar.
db.reported_numbers.updateOne(
  { number },
  { $inc: { reportCount: 1 }, $set: { lastReportedAt: now }, $setOnInsert: { firstReportedAt: now } },
  { upsert: true });

// Yalnız bekleyen geri bildirim onaylanır. İkinci karar eşleşme bulamaz ve null döner.
db.user_feedback.findOneAndUpdate(
  { _id, status: 'pending' },
  { $set: { status: 'approved', reviewedBy, reviewedAt: now } });
```

Kanıt: [03-crud.txt](../evidence/mongo/05-crud/03-crud.txt)

### 6.2 REST API üzerinden

Aynı işlemler uygulamanın kendi uçlarından da izlendi. Çağrılardan önce ve sonra ilgili belge veritabanından okundu. 13 adımın hepsi beklenen sonucu verdi:

| Adım | Uç | HTTP | Veritabanındaki etkisi |
|---|---|---|---|
| Okuma | `GET /education-contents` | 200 | Değişiklik yok |
| Güncelleme ve ekleme | `PATCH /admin/feedback/{id}` | 200 | Durum `approved` olur, `audit_logs`'a 1 kayıt eklenir |
| Aynı kayda ikinci karar | `PATCH /admin/feedback/{id}` | 409 | Belge değişmez |
| Yetkisiz kullanıcı | `PATCH /admin/feedback/{id}` | 403 | Belge değişmez |
| Eşik değişikliği | `PUT /admin/settings` | 200 | 2 ayar güncellenir, 2 denetim kaydı eklenir |
| `$` ile başlayan anahtar | `PUT /admin/settings` | 400 | Belge değişmez |

Son satır NoSQL enjeksiyonuna karşı önlemi gösterir. Gövdede sözleşmede olmayan her alan reddedilir. Böylece `$set` ya da `$where` gibi bir operatör sorguya ulaşamaz.

Kanıt: [01-api-crud-trace.txt](../evidence/mongo/09-api-crud/01-api-crud-trace.txt)

### 6.3 Geri bildirimden yeni modele

Kullanıcının "bu sonuç yanlış" bildirimi, yönetici onaylarsa modelin eğitim verisine girer. Akış üç koleksiyondan geçer:

| Adım | Koleksiyon | İşlem |
|---|---|---|
| 1. Kullanıcı düzeltme önerir | `user_feedback` | `upsert`; mesaj metni `$setOnInsert` ile kopyalanır, durum `pending` olur |
| 2. Yönetici onaylar | `user_feedback` | Koşullu `findOneAndUpdate` (§6.1, son örnek) |
| 3. Eğitim betiği kayıtları seçer | `user_feedback` | Onaylı, düzeltme içeren ve daha önce kullanılmamış kayıtlar okunur |
| 4. Yeni sürüm kaydedilir | `model_versions` | `insertOne`; önceki sürüm (`parentVersion`), metrikler ve `isActive: false` ile |
| 5. Örnekler eklenir | `training_samples` | `textHash` üzerinden `upsert`; kaynak `feedback`, bölme `train` |
| 6. Kayıtlar işaretlenir | `user_feedback` | `usedInModelVersion` alanına yeni sürüm yazılır |

```js
// 3. adım: yalnız onaylı ve henüz kullanılmamış düzeltmeler. null, alanın hiç olmadığı belgeleri de bulur.
db.user_feedback.find({
  status: 'approved', isCorrect: false,
  suggestedLabel: { $in: ['normal', 'advertisement', 'fraud'] },
  usedInModelVersion: null });

// 5. adım: textHash, normalize edilmiş metnin SHA-256 özetidir. Aynı metin ikinci kez eklenmez.
db.training_samples.updateOne(
  { textHash },
  { $set: sample, $setOnInsert: { createdAt: now } },
  { upsert: true });
```

Akış 15 geri bildirimle denendi: 10 onaylı, 2 reddedilmiş, 3 bekleyen. Yalnız onaylı 10 kayıt eğitim verisine girdi ve `v1.1` olarak işaretlendi. Betik ikinci kez çalıştırıldığında okunacak kayıt kalmadığı için hiçbir şey yazmadı.

Yeni sürüm yalnız ölçüleri korursa etkinleşir: macro-F1 ve dolandırıcılık duyarlılığı en çok 0,01 düşebilir. Denemede `v1.1` bu koşulu sağlamadı (macro-F1 0,905 → 0,885; duyarlılık 0,708 → 0,625). Kaydı saklandı, `v1.0` aktif kaldı.

Kanıt: [01-retrain.txt](../evidence/mongo/k1-10-retrain/01-retrain.txt), [01-export-crud.txt](../evidence/mongo/k1-09-export/01-export-crud.txt)

## 7. Veri tutarlılığı

MongoDB yabancı anahtar denetimi yapmaz. Bu boşluğu dört yolla kapattık:

1. **Benzersiz indeksler** tekrar kaydı engeller. Örneğin aynı mesaj iki kez ihbar edilemez: `complaints {userId, messageId}`. Kısmi benzersiz indeks de aynı anda birden çok aktif model kaydını engeller: `model_versions {isActive: 1}`, yalnız `isActive: true` olan belgeler için. Pasif sürümler bu kurala girmediği için eski modellerin kayıtları silinmeden kalır ([02-schema-indexes.txt](../evidence/mongo/k1-09-export/02-schema-indexes.txt)).
2. **Koşullu güncellemeler** eşzamanlı isteklerin birbirini ezmesini önler (§6.1, son örnek).
3. **Süreli kayıtlar** sunucu tarafından silinir. `sessions.expiresAt` üzerindeki TTL indeksi denendi ve süresi geçen oturum silindi ([03-validator-test.txt](../evidence/mongo/03-collections/03-validator-test.txt)). TTL izleyicisi 60 saniyede bir çalışır, bu yüzden silme yaklaşık bir dakika gecikebilir.
4. **Denetim betiği** veri yüklendikten sonra çalışır: 28 referans ve kopya denetimi, günlük sayaçların ham kayıtla karşılaştırılması ve risk bandı kontrolü. Sonuç: `0 yetim, 0 uyumsuzluk`.

Kanıt: [02-seed-check.txt](../evidence/mongo/05-crud/02-seed-check.txt)

## 8. Kümeleme: aggregation pipeline (İster 6)

### 8.1 Uygulamada kullanılan dört pipeline

Yönetici panosundaki her grafik bir uca, her uç bir pipeline'a karşılık gelir. Pipeline tanımı tek yerdedir (`packages/db-models/pipelines/stats.js`). Hem uygulama hem kanıt betikleri aynı tanımı kullanır.

| Pipeline | Kaynak | Başlıca aşamalar | Ürettiği bilgi |
|---|---|---|---|
| `summary` | `daily_stats` | `$match`, `$facet`, `$group`, `$lookup`, `$project` | Toplam, etiket ve risk dağılımı, dolandırıcılık oranı |
| `weekly-by-category` | `risk_events` | `$match`, `$facet`, `$group` (iki kez), `$lookup`, `$sort` | Haftalara göre dolandırıcılık kategorileri |
| `top-reported-numbers` | `complaints` | `$match`, `$facet`, `$group` (iki kez), `$sort`, `$limit`, `$lookup` | En çok ihbar edilen numaralar |
| `malicious-domains` | `messages.links[]` | `$match`, `$facet`, `$unwind`, `$group`, `$sort`, `$limit`, `$lookup` | En sık görülen zararlı alan adları |

`malicious-domains` pipeline'ının sadeleştirilmiş hâli:

```js
db.messages.aggregate([
  // 1. Önce süz: indeks kullanılabilsin, sonraki aşamalara az belge geçsin
  { $match: { createdAt: { $gte: start, $lt: end }, 'links.verdict': 'malicious' } },
  // 2. Bağlantı dizisini aç, yalnız zararlı olanları tut
  { $unwind: '$links' },
  { $match: { 'links.verdict': 'malicious' } },
  // 3. Adresten alan adını çıkar (gerçek kodda $regexFind), grupla ve say
  { $group: { _id: '$domain', count: { $sum: 1 } } },
  { $sort: { count: -1, _id: 1 } },
  { $limit: 10 },
  // 4. Alan adı kara listede mi?
  { $lookup: { from: 'blacklisted_domains', localField: '_id', foreignField: 'domain', as: 'blacklist' } }
]);
```

Üç tasarım kararı:

- **Hafta sınırı:** Gruplama `$dateTrunc` ile `Europe/Istanbul` saat diliminde yapılır. UTC kullanılsaydı İstanbul'da pazartesi 00.00 ile 03.00 arasındaki kayıtlar önceki haftaya düşerdi.
- **Boş sonuç:** `$facet`, eşleşen kayıt olmasa da bir belge üretir. Grafikler veri yokken hata değil sıfır gösterir.
- **Maskeleme:** Telefon numarası pipeline içinde maskelenir (`+90 5** *** ** 28`). Açık numara bu uçtan dışarı çıkmaz.

### 8.2 Ek pipeline'lar

| Pipeline | Gösterdiği aşama | Sonuç |
|---|---|---|
| Sağlama | `$facet`, `$bucket` | Özet, ham kayıttan yeniden hesaplandı. 3 pencere ve 4 kırılımda 12/12 aynı |
| Kategori ağacı | `$graphLookup` | 5 kök, 13 yaprak kategori, alt ağaçlarda toplam 70 etkin kalıp |
| Hareketli ortalama | `$setWindowFields` | Günlük sayının 7 günlük ortalaması |
| Yeniden hesaplama | `$merge` | `daily_stats` ham kayıttan üretildi. 180 günün 180'i aynı |
| Eğitim verisi dağılımı | İki aşamalı `$group`, `$arrayToObject` | Sınıf ve kaynak başına örnek sayısı; 5.018 örnek ([pipeline](../evidence/mongo/k1-09-export/03-pipelines.md), [güncel sayım](../evidence/mongo/k1-09-export/04-reexport-after-review.txt)) |

Sağlama önemlidir, çünkü `daily_stats` önceden hesaplanmış bir kopyadır. Ham kayıttan bulunan sonucun aynı çıkması, bu kopyanın doğru tutulduğunu gösterir.

Kanıt: [01-stats.txt](../evidence/mongo/06-aggregation/01-stats.txt), [02-cross-check.txt](../evidence/mongo/06-aggregation/02-cross-check.txt), [03-extras.txt](../evidence/mongo/06-aggregation/03-extras.txt)

## 9. Kullanıcı tanımlı fonksiyonlar (İster 7)

### 9.1 SQL Server ile karşılaştırma

Derste kullanıcı tanımlı fonksiyon SQL Server'ın `CREATE FUNCTION` komutuyla anlatıldı. MongoDB'de bu komut yoktur. Fonksiyon gövdesi JavaScript ile yazılır ve pipeline'a `$function` ya da `$accumulator` operatörüyle verilir.

```sql
-- SQL Server (karşılaştırma için yazıldı, projede çalıştırılmadı)
CREATE FUNCTION dbo.RiskLevel (@score INT, @medium INT, @high INT)
RETURNS VARCHAR(6) AS
BEGIN
  RETURN CASE WHEN @score >= @high THEN 'high'
              WHEN @score >= @medium THEN 'medium'
              ELSE 'low' END
END;
```

```js
// MongoDB (projedeki fonksiyon)
function riskLevel(score, medium, high) {
  if (score === null || score === undefined) return null;
  if (score >= high) return 'high';
  if (score >= medium) return 'medium';
  return 'low';
}
db.analysis_results.aggregate([
  { $project: { level: { $function: { body: riskLevel.toString(), args: ['$riskScore', 40, 70], lang: 'js' } } } }
]);
```

| | SQL Server | MongoDB |
|---|---|---|
| Tanımın yeri | Veritabanında saklanır | Sorguyla birlikte gönderilir |
| Dil | T-SQL | JavaScript |
| Satır ya da belge başına değer | Skaler fonksiyon | `$function` |
| Grup başına değer | Kullanıcı tanımlı toplama (CLR) | `$accumulator` |

### 9.2 Yazılan fonksiyonlar

| Fonksiyon | Tür | Ne yapar | Doğrulama |
|---|---|---|---|
| `riskLevel` | `$function` | Puanı risk düzeyine çevirir, eşikleri `settings`'ten alır | 50.000 belgede saklanan değerle 0 uyumsuzluk |
| `maskPhone` | `$function` | Telefon numarasını maskeler | 283 numarada yerleşik operatörle aynı sonuç |
| `topTerms` | `$accumulator` | Kategori başına en sık 10 tetikleyici ifadeyi bulur | 6 kategoride `$group` sayımıyla aynı |
| `userSummary(email)` | Kabuk fonksiyonu | Kullanıcının mesaj ve ihbar özeti | Çıktıda parola özeti yok |
| `weeklyReport(weekStart)` | Kabuk fonksiyonu | Dört pipeline ile haftalık rapor | Bant toplamı özetle aynı (1.802) |

`$accumulator` dört adımla çalışır: `init` boş sayaç kurar, `accumulate` her belgede sayacı artırır, `merge` ara sonuçları birleştirir, `finalize` ilk 10'u seçer.

Bu çalışmada beklemediğimiz bir davranışla karşılaştık: sunucunun JavaScript motoru Türkçe küçük harf kuralını uygulamıyor. `toLocaleLowerCase('tr')`, "I" harfini "ı" yerine "i" yapıyor. Bu yüzden `İ` ve `I` harflerini fonksiyonda kendimiz dönüştürdük.

### 9.3 Ne zaman kullanılmalı

Aynı hesabı 50.000 belgede iki yolla yaptık. Sonuçlar ve sorgu planı aynı, süreler farklıdır:

| Yöntem | Sunucu süresi |
|---|---:|
| `$function` (JavaScript) | 109 ms |
| `$switch` (yerleşik operatör) | 34 ms |

Kullanıcı tanımlı fonksiyon 3,2 kat yavaştır, çünkü her belge için JavaScript motoruna geçilir. Ayrıca MongoDB 8.0 bu operatörleri kullanımdan kaldırılacak (deprecated) olarak işaretledi. Bu iki nedenle:

- proje 7.0 sürümünde tutuldu,
- REST uçlarındaki pipeline'larda yalnız yerleşik operatör kullanıldı,
- bu kural otomatik testle korunuyor: pipeline kodunda `$function` geçerse test başarısız olur.

Kanıt: [01-udf-demo.txt](../evidence/mongo/07-udf/01-udf-demo.txt), [02-function-vs-switch.txt](../evidence/mongo/07-udf/02-function-vs-switch.txt)

## 10. Sorgu performansı (İster 8)

### 10.1 Yöntem

Önce uygulamanın çalıştırdığı sorgular koddan çıkarıldı, sonra bunlara göre indeksler tasarlandı. Bileşik indeks kuralını (S1) ve metin indeksini (S5) göstermek için iki sorgu daha eklendi; bugün bu ikisini kullanan bir uç yoktur. Toplam 11 performans indeksi vardır. Aynı sorgu önce indeks gizlenmişken (`hideIndex`), sonra görünürken `explain('executionStats')` ile ölçüldü. Ölçümler verinin geçici bir kopyasında yapıldı. Tek istisna zaman serisi sorgusudur; o, asıl koleksiyon yalnız okunarak ölçüldü.

### 10.2 Önce ve sonra

| Sorgu | Okunan belge (önce) | Okunan belge (sonra) | Dönen | Süre, ms (önce → sonra) |
|---|---:|---:|---:|---:|
| S1. Kullanıcının yüksek puanlı dolandırıcılık mesajları | 50.000 | 69 | 69 | 27 → 2 |
| S2. Aile uyarıları, ilk 20 | 50.000 | 20 | 20 | 24 → 1 |
| S3. Kullanıcının bildirimleri, ilk 20 | 7.378 | 20 | 20 | 5 → 1 |
| S4. Analiz kaydını bulma | 50.000 | 1 | 1 | 23 → 1 |
| S5. Metinde "kargo" arama | 50.000 | 7.168 | 7.168 | 54 → 32 |
| S6. Bekleyen geri bildirimler, ilk 20 | 1.000 | 20 | 20 | 2 → 2 |
| S7. Zararlı alan adları grafiği | 50.000 | 969 | 969 | 31 → 13 |
| S8. İhbar edilen numaralar grafiği | 1.500 | 0 | 444 | 5 → 5 |
| S9. Özet kutucukları | 52 | 52 | 52 | 3 → 3 |
| S10. Haftalık kategori grafiği | 684 | 684 | 318 | 9 → 8 |
| S11. Kurumdaki ihbarların durum ilerletme turu | 1.443 | 0 | 0 | 3 → 1 |
| S12. Mesaj geçmişi, ilk 20 | 50.000 | 20 | 20 | 23 → 1 |

Tablodan çıkardıklarımız:

- **En önemli bulgu S4'tür.** Her mesaj analizinin son adımı, indeks yokken 50.000 belgenin hepsini tarıyordu. Mesaj sayısı arttıkça her analiz yavaşlayacaktı.
- **S8'de süre iyileşmedi.** İndeks sorguyu tümüyle karşıladığı için hiç belge okunmuyor, ama 1.500 belgede bunun süreye etkisi görünmüyor. Yararı koleksiyon büyüdükçe beklenir.
- **S9 ve S10'a indeks eklenmedi.** Biri `_id` aralığını, öteki zaman serisinin kümelenmiş indeksini zaten kullanıyor. 1 ms'lik fark ölçüm gürültüsüdür.
- **Her sorguya indeks eklenmedi.** İhbar listesinde aynı indeks denendi: en çok ihbarı olan kullanıcıda 25 yerine 20 belge okundu. Bu kazanç, her ihbar yazmasındaki ek işe değmediği için indeks kurulmadı.
- **S5'te iki sorgu eşdeğer değildir.** Önceki düzenli ifade yalnız "kargo" dizisini arar. Metin indeksi Türkçe kökü bulur: "kargonuz" araması 7.168 belge döndürür, aynı sözcük düzenli ifadeyle 0 belge bulur.

### 10.3 Kullanılan teknikler

**Bileşik indekste alan sırası (ESR).** Eşitlik, sıralama, aralık sırası izlenir. S1 iki farklı sırayla denendi:

| İndeks | Okunan anahtar | Bellekte sıralama |
|---|---:|---|
| `{userId, label, createdAt, riskScore}` (ESR) | 70 | Yok |
| `{userId, label, riskScore, createdAt}` | 69 | Var |

İkinci indeks bir anahtar az okur, ama sonucu bellekte sıralamak zorunda kalır. Bu, büyük sonuç kümelerinde ve sayfalamada pahalıdır.

**Kısmi indeks.** Yeniden denenecek bildirimler için yalnız `status: 'queued'` kayıtları indekslendi. Boyut 45.056 bayttan 8.192 bayta indi. Ölçüm anında kuyrukta bekleyen bildirim yoktu; bu yüzden kazanç en iyi durumu gösterir.

**Ön hesaplama (kova).** 8 haftalık özet iki yolla hesaplandı:

| Kaynak | Okunan belge | Süre |
|---|---:|---:|
| `daily_stats` (günlük kova) | 52 | 3 ms |
| `analysis_results` (ham kayıt) | 50.000 | 839 ms |

**İndeks türleri.** Projede yedi tür kullanıldı: benzersiz, bileşik, metin, TTL, kısmi, çok anahtarlı (multikey) ve sorguyu kapsayan.

### 10.4 İndeksin bedeli

Her indeks, her yazmada ek iş demektir. Bu yüzden her indeks ölçülmüş bir sorguya ya da bir doğruluk kuralına karşılık gelir. S1 ve S5'in indeksleri gerçek kullanımda, onları kullanan bir uç eklenmeyecekse kaldırılmalıdır. Tasarımda düşünülen üç indeks, onları kullanan sorgu olmadığı için kurulmadı.

Kanıt: [03-measure.txt](../evidence/mongo/10-performance/03-measure.txt), ayrıntı: [performance.md](performance.md)

## 11. Yetkilendirme (İster 9)

Sistemde iki ayrı yetki katmanı vardır. Biri servislerin veritabanındaki, öteki kullanıcıların uygulamadaki yetkisini belirler.

| | Veritabanı katmanı | Uygulama katmanı |
|---|---|---|
| Kimin yetkisi | Servisler ve analist | Son kullanıcılar |
| Tanım | 7 veritabanı kullanıcısı, 6 özel rol | 2 rol (`user`, `admin`), 26 izin |
| Denetleyen | MongoDB sunucusu | Gateway |
| Ret yanıtı | Hata kodu 13 (`Unauthorized`) | HTTP 403 |

Son kullanıcılar MongoDB kullanıcısı değildir. Bir kullanıcının başkasının kaydını görmesini sorgulardaki `userId` süzgeci engeller. Başkasına ait kayıt istendiğinde yanıt 404'tür; böylece kaydın varlığı da açığa çıkmaz.

### 11.1 En az yetki

Hiçbir servis yerleşik `readWrite` rolünü kullanmaz. Her servisin rolü koleksiyon koleksiyon yazıldı:

| Kullanıcı | Yapabildiği | Yapamadığına örnek |
|---|---|---|
| `gateway_rw` | 20 koleksiyonda işine göre okuma ve yazma | Denetim kaydını okuyamaz ve silemez, yalnız ekler |
| `link_check_rw` | `link_checks` ve `blacklisted_domains` | Mesajları okuyamaz |
| `notification_rw` | `notifications` yazar; kullanıcı, grup ve şablonları okur | Şablon değiştiremez |
| `complaint_soap_rw` | Yalnız `institution_complaints` | Kullanıcıları okuyamaz |
| `ml_service` | Eğitim verisi ve model sürümleri; geri bildirimi okur ve işaretler; `scam_patterns` koleksiyonunu okur | Mesajları okuyamaz |
| `analyst_ro` | İstatistik koleksiyonlarını okur | `users` yerine maskeli `v_users_masked` görünümünü görür |
| `admin` | Kurulum, veri yükleme, denetim kaydını okuma | (kök kullanıcı, servisler kullanmaz) |

Amaç, bir servis ele geçirilse bile zararı sınırlamaktır. Örneğin gateway'in veritabanı parolası çalınsa bile saldırgan `audit_logs` içindeki kayıtları okuyamaz, değiştiremez ve silemez.

Koleksiyon bazında tam matris Ek D'dedir.

### 11.2 Sınama

Her kullanıcıyla gerçek bağlantı kurulup 22 işlem denendi. 13'ünün reddedilmesi, 9'unun izinli olması bekleniyordu. Hepsi beklendiği gibi sonuçlandı. Çıktıdan üç satır:

```text
| 3  | gateway_rw      | audit_logs.remove     | red  | red  | 13 | denetim kaydı silinemez
| 8  | ml_service      | messages.find         | red  | red  | 13 | mesaj metni yalnız user_feedback kopyasında
| 15 | notification_rw | notifications.update  | izin | izin | 0  | readAt yazımı
```

Kimliksiz bağlantı ve yanlış parola da ayrıca denendi, ikisi de reddedildi ([03-auth-rejected.txt](../evidence/mongo/01-setup/03-auth-rejected.txt)).

### 11.3 Kişisel verinin korunması

- Parola yalnız bcrypt özeti, yenileme belirteci yalnız SHA-256 özeti olarak saklanır.
- Bildirim kayıtları ve e-postalar şüpheli mesajın metnini ve bağlantısını taşımaz.
- Aile üyesi varsayılan olarak yalnız risk özetini görür. Mesaj metni, korunan kişi izin verirse görünür.

Kanıt: [01-authz-test.txt](../evidence/mongo/11-authz/01-authz-test.txt)

## 12. Ön yüz (İster 10)

Ön yüz Vue.js ile yazıldı. Yönetici panosundaki dört bileşen §8.1'deki dört pipeline'ın sonucunu gösterir.

![Yönetici istatistik panosu](../evidence/mongo/10-stats-mapping/screens/00-admin-stats.png)

*Şekil 2. Yönetici panosu, son 8 hafta, yapay veri. Her bileşenin altında verinin geldiği koleksiyon ve uç yazar. Üstteki "Sahte kip etkin" rozeti sınıflandırıcının deneme kipini gösterir. Grafiklerdeki sayılar veritabanından gelir.*

| Bileşen | Uç | Pipeline | Koleksiyon |
|---|---|---|---|
| Özet kutucukları | `GET /stats/summary` | `summaryPipeline` | `daily_stats` |
| Haftalara göre kategoriler (yığılmış sütun) | `GET /stats/weekly-by-category` | `weeklyByCategoryPipeline` | `risk_events` |
| En çok ihbar edilen numaralar (çubuk) | `GET /stats/top-reported-numbers` | `topReportedNumbersPipeline` | `complaints`, `reported_numbers` |
| En sık zararlı alan adları (çubuk) | `GET /stats/malicious-domains` | `maliciousDomainsPipeline` | `messages.links[]` |

Ekrandaki verinin doğruluğu üç noktada karşılaştırıldı: pipeline'ın mongosh çıktısı, API yanıtı ve tarayıcının aldığı yanıt. Dört bileşenin dördünde de üçü birebir aynıdır ([sonuç tablosu](../evidence/mongo/10-stats-mapping/README.md)).

Bu uçlara yalnız yönetici erişebilir. Oturumsuz istek 401, normal kullanıcı 403 alır ([01-api-vs-mongosh.txt](../evidence/mongo/08-stats-api/01-api-vs-mongosh.txt)).

## 13. Sınırlılıklar

- **Ölçüm verisi yapaydır.** Performans sonuçları gerçek kullanım yükünü temsil etmez. Dağılımlar (örneğin yüzde 15 dolandırıcılık oranı) bizim seçimimizdir ve gerçek hayata ilişkin bulgu sayılmaz.
- **Tek düğüm kullanıldı.** Yüksek erişilebilirlik, çoğaltma ve parçalama (sharding) kapsam dışıdır. Sunucu durursa sistem veri yazamaz.
- **Analiz kaydı dört koleksiyona ayrı ayrı yazılır.** Transaction olmadığı için istatistik yazımı başarısız olursa analiz yine kaydedilir, ama sayaçlar eksik kalır. `daily_stats`, ham kayıttan `$merge` pipeline'ıyla yeniden üretilebilir.
- **Yeniden eğitim üç koleksiyona ayrı ayrı yazar.** Transaction olmadığı için geri bildirim kayıtları en son işaretlenir. Betik bundan önce durursa kayıtlar kullanılmamış görünür ve sonraki koşuda yeniden okunur. Örnekler o sırada eklenmişse kopya oluşmaz, ama kayıtların işareti eksik kalır; yarım kalan koşu elle incelenmelidir.
- **Yazma izi sabit yanıtlı bir sınıflandırıcıyla alındı.** §1.2'deki kanıt, veritabanına yazılanları gösterir. Modelin doğruluğunu göstermez.
- **Kurum ihbar servisi simülasyondur.** `institution_complaints` koleksiyonunu gerçek bir kurum değil, ekibin yazdığı SOAP servisi doldurur.
- **Aile daveti belirteci açık saklanır.** Tek kullanımlık ve sürelidir, ama yenileme belirteci gibi özetlenmez. Gerçek kullanımda onun da yalnız özeti tutulmalıdır.

## 14. Sonuç

Proje ders isterlerinin onunu da çalışan bir uygulama içinde ele aldı ve her birini komut çıktısıyla destekledi. Çalışmadan üç sonuç çıkardık:

1. **Şema esnekliği kuralsızlık değildir.** Alanları değişen mesajları tek koleksiyonda tutabildik, ama veriyi güvenilir kılan şema doğrulayıcıları, benzersiz indeksler ve denetim betiği oldu.
2. **Modelleme, sorgudan başlar.** En büyük hız kazancı, veriyi okunacağı biçimde saklamaktan geldi. Günlük kova, 50.000 belge yerine 52 belge okunmasını sağladı.
3. **Ölçmeden karar verilmemeli.** Her analizde yapılan tam taramayı ve kullanıcı tanımlı fonksiyonun yavaşlığını ancak ölçünce gördük. Bir indeksin küçük veride süreyi iyileştirmediğini de böyle öğrendik.

Gelecekte çoğaltma kümesine geçilmesi çok belgeli transaction'ı da mümkün kılar ve §13'teki ikinci, üçüncü ve dördüncü sınırlılığı giderir.

## Kaynakça

1. MongoDB, "Data Modeling". https://www.mongodb.com/docs/manual/data-modeling/
2. MongoDB, "MongoDB Limits and Thresholds". https://www.mongodb.com/docs/manual/reference/limits/
3. MongoDB, "Schema Validation". https://www.mongodb.com/docs/manual/core/schema-validation/
4. MongoDB, "Time Series Collections". https://www.mongodb.com/docs/manual/core/timeseries-collections/
5. MongoDB, "Aggregation Pipeline". https://www.mongodb.com/docs/manual/core/aggregation-pipeline/
6. MongoDB, "$function (v8.0)". https://www.mongodb.com/docs/v8.0/reference/operator/aggregation/function/
7. MongoDB, "The ESR (Equality, Sort, Range) Guideline". https://www.mongodb.com/docs/manual/tutorial/equality-sort-range-guideline/
8. MongoDB, "Hidden Indexes". https://www.mongodb.com/docs/manual/core/index-hidden/
9. MongoDB, "Role-Based Access Control". https://www.mongodb.com/docs/manual/core/authorization/
10. Microsoft, "CREATE FUNCTION (Transact-SQL)". https://learn.microsoft.com/en-us/sql/t-sql/statements/create-function-transact-sql
11. YZM 3101 Veritabanı Yönetim Sistemleri ders slaytları, Hafta 3, 4, 11 ve 12.
12. Karasoy, O., Ballı, S. (2022). "Spam SMS Detection for Turkish Language with Deep Text Analysis and Deep Learning Methods". *Arabian Journal for Science and Engineering*, 47(8), 9361–9377. https://doi.org/10.1007/s13369-021-06187-1

Erişim tarihi: 16 Aralık 2026.

## Ek A. Sonuçları yeniden üretme

Gerekenler: Docker, Node.js 24 ve Git Bash ya da Linux kabuğu. Parolalar `.env` dosyasındadır, depoya konmaz. Kurulum ayrıntısı [setup.md](setup.md) dosyasındadır.

```bash
docker compose up -d mongo            # MongoDB, kullanıcılar, koleksiyonlar, roller
npm ci
npm run seed -- --reset               # yapay veriyi yükler; var olan uygulama verisini siler
bash db/evidence/05-crud.sh           # CRUD (veriyi yeniden yükler)
bash db/evidence/06-aggregation.sh    # pipeline'lar
bash db/evidence/07-udf.sh            # kullanıcı tanımlı fonksiyonlar
bash db/evidence/10-performance.sh    # indeks ölçümleri
bash db/evidence/11-authz.sh          # yetki sınaması
```

Betikler çıktıyı varsayılan olarak geçici bir klasöre yazar, depodaki kanıtları değiştirmez.

Bütün kanıtlar tek komutla da üretilebilir. Bu komut yığının tamamını ister ve çıktıları `docs/evidence/mongo/` altına yazar (sırası ve ön koşulları `db/evidence/all.sh` başında):

```bash
docker compose up -d --build --wait
npm run nosql:evidence                # 12 betik sırayla; temiz kurulumda denendi (k4-12-nosql-evidence/01-clean-run.txt)
bash db/evidence/export-samples.sh    # koleksiyon başına 3 örnek belge (docs/nosql/samples/export/)
```

## Ek B. Ayrıntılı belgeler

| Konu | Belge |
|---|---|
| 24 koleksiyonun alanları, örnekleri ve sahiplik matrisi | [data-model.md](data-model.md) |
| Aggregation pipeline'ları | [aggregation.md](aggregation.md) |
| Kullanıcı tanımlı fonksiyonlar | [udf.md](udf.md) |
| İndeksler ve ölçümler | [performance.md](performance.md) |
| Yetkilendirme | [authz.md](authz.md) |
| API üzerinden CRUD | [api-crud.md](api-crud.md) |
| Grafik ve pipeline eşlemesi | [stats-mapping.md](stats-mapping.md) |

## Ek C. Servis–koleksiyon sahiplik matrisi

**Y** = yazar (insert/update/delete), **O** = okur, **Y/O** = ikisi. Gateway modülleri ayrı sütunlardır; hepsi `gateway_rw` veritabanı kullanıcısıyla bağlanır. Kaynak: [data-model.md](data-model.md) §4.

| Koleksiyon | auth | messages | complaints | family | notifications (modül) | stats | education | admin | link-check | notification (servis) | complaint-soap | ml-service | seed | admin DB kullanıcısı |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| users | Y/O | | | O | Y (preferences) | | | | | O | | | Y | |
| roles | O | | | | | | | | | | | | Y | |
| family_groups | | | | Y/O | | | | | | O | | | Y | |
| devices | Y/O | | | | | | | | | | | | Y | |
| sessions | Y/O | | | | | | | | | | | | Y | |
| messages | | Y/O | O | O | | O | | O | | | | | Y | |
| analysis_results | | Y/O | O | | | O | | | | | | | Y | |
| link_checks | | | | | | | | | Y/O | | | | Y | |
| scam_categories | | | | | | O | | | | | | | Y | |
| scam_patterns | | O | | | | | | | | | | O | Y | |
| reported_numbers | | O | Y/O | | | O | | | | | | | Y | |
| blacklisted_domains | | | | | | O | | | Y/O | | | | Y | |
| complaints | | | Y/O | | | O | | | | | | | Y | |
| institution_complaints | | | | | | | | | | | Y/O | | Y | |
| notifications | | | | | O | | | | | Y/O | | | Y | |
| notification_templates | | | | | | | | | | O | | | Y | |
| user_feedback | | Y | | | | | | Y/O | | | | Y/O (usedInModelVersion) | Y | |
| training_samples | | | | | | | | | | | | Y/O | | |
| model_versions | | O | | | | O | | | | | | Y/O | | |
| daily_stats | | Y | | | | O | | | | | | | Y | |
| risk_events | | Y | | | | O | | | | | | | Y | |
| audit_logs | Y | Y | Y | | | | | Y | | | | | Y | O |
| education_contents | | | | | | | O | | | | | | Y | |
| settings | | O | | | | | | Y/O | | | | | Y | |

Denetim: 24 satırın her birinde en az bir Y ve en az bir O vardır. `training_samples` ve `model_versions` satırlarında seed yazmaz, aktarımı ml-service betikleri yapar. `notifications` koleksiyonunu (readAt dahil) yalnız notification servisi yazar. Seed yalnız demo geçmişi için doldurur. `audit_logs` koleksiyonunu gateway yazar, `admin` DB kullanıcısı okur. `complaint-soap` yalnız `institution_complaints` koleksiyonuna dokunur.

## Ek D. Rol-ayrıcalık matrisi

Her servis kullanıcısının tek bir özel rolü vardır (`fs_<servis>`). Kısaltmalar: **O** find (okuma; aggregate, count ve `$lookup` dahil), **E** insert, **G** update, **S** remove, **İ** createIndex. "—" erişim yok. Gerekçeler: [authz.md](authz.md) §2.

| Kullanıcı | Rol |
|---|---|
| `gateway_rw` | `fs_gateway` |
| `link_check_rw` | `fs_link_check` |
| `notification_rw` | `fs_notification` |
| `complaint_soap_rw` | `fs_complaint_soap` |
| `ml_service` | `fs_ml_service` |
| `analyst_ro` | `fs_analyst` |
| `admin` (admin DB) | `root` (kurulum, seed, kanıt betikleri, `audit_logs` okuma) |

| Koleksiyon | `gateway_rw` | `link_check_rw` | `notification_rw` | `complaint_soap_rw` | `ml_service` | `analyst_ro` | `admin` |
|---|---|---|---|---|---|---|---|
| `users` | OEG | — | O | — | — | — | tümü |
| `roles` | O | — | — | — | — | — | tümü |
| `family_groups` | OEG | — | O | — | — | — | tümü |
| `devices` | OEG | — | — | — | — | — | tümü |
| `sessions` | OEGS | — | — | — | — | — | tümü |
| `messages` | OES | — | — | — | — | — | tümü |
| `analysis_results` | OEG | — | — | — | — | O | tümü |
| `link_checks` | — | OEG | — | — | — | — | tümü |
| `scam_categories` | O | — | — | — | — | O | tümü |
| `scam_patterns` | O | — | — | — | O | — | tümü |
| `reported_numbers` | OEG | — | — | — | — | O | tümü |
| `blacklisted_domains` | O | OEG | — | — | — | O | tümü |
| `complaints` | OEG | — | — | — | — | — | tümü |
| `institution_complaints` | — | — | — | OEGİ | — | — | tümü |
| `notifications` | O | — | OEGİ | — | — | — | tümü |
| `notification_templates` | — | — | O | — | — | — | tümü |
| `user_feedback` | OEG | — | — | — | OG | — | tümü |
| `training_samples` | — | — | — | — | OEGS | — | tümü |
| `model_versions` | O | — | — | — | OEG | O | tümü |
| `daily_stats` | OEG | — | — | — | — | O | tümü |
| `audit_logs` | E | — | — | — | — | — | tümü |
| `education_contents` | O | — | — | — | — | — | tümü |
| `settings` | OEG | — | — | — | — | — | tümü |
| `risk_events` | OE | — | — | — | — | O | tümü |
| `v_users_masked` | — | — | — | — | — | O | tümü |

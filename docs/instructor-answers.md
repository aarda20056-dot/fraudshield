# Hocanın cevapları ve açık sorular

Kart: ORT-03 (sorumlu: Kişi 4). Son güncelleme: 2026-12-10.

## Kaynaklar

Bu dosyadaki cevaplar üç kaynağa dayanır:

- **[H]** Hocanın sözlü veya yazılı cevabı. Bunlar 2026-12-06'dan önce alındı, kesin tarih kayıtlı değil.
- **[D]** Ders belgeleri. Ekibe 2026-12-10'da Kişi 4 (Erdem) iletti:
  - NoSQL dersi (YZM 3101, Veritabanı Yönetim Sistemleri): proje isterleri metni, haftalık slaytlar ve sunum şablonu.
  - SOA dersi (YZM 3219, Servis Odaklı Mimari, Doç. Dr. Müge Özçevik): SOA1 "Proje İsterleri" slaydı ve haftalık slaytlar.
- **[E]** Ekip kararı. Ders belgeleri bir soruya cevap vermiyorsa, ekip adına Kişi 4 (Erdem) karar verir.

Ekip, açık soruları hocalara e-postayla göndermemeye karar verdi (Erdem, 2026-12-10). Sorular ders belgelerinden cevaplandı. Belgelerde cevabı olmayan soruya ekip kararı yazıldı.

## Alınan cevaplar

| Konu | Cevap | Kaynak |
|---|---|---|
| 6 katman | İşletme alanı, iş prosesi, iş hizmeti, altyapı hizmetleri, bileşen gerçekleme, operasyonel bileşenler. Bizdeki karşılıkları: [`soa-layers.md` §1](soa-layers.md#1-katman-tablosu). | [H] |
| Veri kümeleme | Aggregation pipeline demek. Cluster kurulumu istenmiyor. | [H] |
| Mimariye uygun API | Ayrı bir iş değil. Node.js/Vue.js API'si ile hazır API'nin mimaride doğru katmana oturması isteniyor. Gösterilecek örnek akış: `POST /messages/analyze` (dört basamak: [`soa-layers.md` §4](soa-layers.md#4-mimariye-uygun-api)). | [H] |
| 5 farklı veri modeli | Belge modelleme biçimleri olarak ele alınır (bkz. `decisions.md` §13.2). Bu bir ekip yorumu. | [E] |

## Açık soruların sonucu

### 1. "İç içe koleksiyon" gömülü belge veya dizi mi demek?

**Cevap: Evet.**

- Kaynak: [D] Hafta 12 "Döküman Tabanlı Depolama" slaytındaki terminoloji tablosu. Tabloda SQL'deki "iç içe tablo/nesne" ve "dizi" kavramlarının MongoDB karşılığı "iç içe belge" olarak verilmiş. Hafta 11 slaytında da "İç içe nesneler bulunabilir" yazıyor.
- Etkisi: Yok. `family_groups.members[]`, `complaints.statusHistory[]` ve `messages.links[]` bu isteri karşılıyor.

### 2. Kullanıcı tanımlı fonksiyon için `$function` yeterli mi?

**Ekip kararı: Yeterli sayılır, ama tek başına `$function` ile bırakılmaz.** [E] Erdem onayladı (2026-12-10).

- Ders belgelerinde cevap yok. NoSQL slaytları MongoDB'de kullanıcı tanımlı fonksiyonu anlatmıyor. Kullanıcı tanımlı fonksiyon örneklerinin hepsi MsSQL için (Hafta 3, Hafta 4 sorguları).
- Kanıtta üç şey gösterilir:
  1. Aggregation içinde `$function` ve `$accumulator` kullanan gerçek bir pipeline. Örnek: mesaj metninden risk göstergesi çıkarmak.
  2. Adı olan, tekrar kullanılabilir bir mongosh JS fonksiyonu. Bu fonksiyon pipeline'a parametre olarak verilir.
  3. NoSQL raporunda, bunu derste anlatılan MsSQL `CREATE FUNCTION` örneğiyle eşleştiren kısa bir not.
- Not: MongoDB 8.0'dan itibaren sunucu tarafı JavaScript (`$function`, `$accumulator`, `$where`) kullanımdan kaldırılma sürecinde. Proje `mongo:7.0` sürümüne sabitlenmiştir, bu yüzden etkilenmez. Raporda bu durum belirtilir.
- Kararı uygulayan: Kişi 4. UDF kartı ve K4-12'deki NoSQL raporunun UDF başlığı bu karara göre yazılır.

### 3. SOAP servisini kendimizin simüle etmesi kabul mü?

**Cevap: Kabul.**

- Kaynak: [D] SOA isterinde yalnızca "SOAP iletişim protokolü ile iletişim sağlama" yazıyor. Dışarıdan hazır bir SOAP servisi kullanılması istenmiyor. SOA11 ve SOA12 slaytları da konuyu SOAP sunucusu ve istemcisi üzerinden anlatıyor.
- Etkisi: Yok. complaint-soap gerçek HTTP ve WSDL ile çalışır. Raporda "kurum ihbar servisinin simülasyonu" diye açıkça belirtilir.

### 4. Hazır API olarak Google Safe Browsing yeterli mi?

**Cevap: Evet.**

- Kaynak: [D] SOA isterinde "En az bir hazır API kullanımı" yazıyor. ProgrammableWeb bağlantıları seçenek olarak verilmiş, zorunlu değil.
- Etkisi: Yok. İkinci bir hazır API ister dışıdır.

### 5. İki dersin tek ortak projeyle teslimi kabul mü?

**Cevap: Evet.**

- Kaynak: [D] NoSQL isterleri metni şöyle başlıyor: "Diğer derslerle birlikte yürüteceğimiz projemize ilişkin isterler…". Metin ayrıca "isterlerin uygun bir bileşimini karşılamanız yeterlidir" diyor.
- Etkisi: Yok. Her ders için ayrı rapor hazırlanır (SOA raporu K2-12'de, NoSQL raporu K4-12'de yazılır; ORT-06'da çapraz okunur).

### 6. Teslim tarihi ve formatı ne?

**Cevap: Belli.**

**Tarihler [D]:**
- SOA dersinde proje sunumları 21.12.2026 (Hafta 15) ve 28.12.2026 tarihlerinde.
- NoSQL dersinde proje sunumları Hafta 16'da, 30.12.2026'da. Ders planında yıl "2025" diye yazılmış, ama sıralamaya göre doğrusu 2026.
- NoSQL isterlerine göre "Detaylı takvim daha sonra duyurulacaktır".

**Format [D]:**
- Sunumda hocanın gönderdiği "Proje Sunum Şablonu" (pptx) kullanılır. Şablonda kapak, proje organizasyonu, bölüm, figür, tablo ve kaynakça slaytları var.
- GitHub ve Trello gibi repoların **herkese görünür** bağlantısı sunumda mutlaka paylaşılır.

**Ekip kararı [E] (Erdem, 2026-12-10):** Proje, iki dersin hocasına yüz yüze sunulur. Her ders için PDF rapor yeterli kabul edilir. Video ya da demo, hoca isterse hazırlanır. Yedek demo videosu ORT-07'de isteğe bağlıdır.
- Kararı uygulayan: ORT-06, ORT-07 ve ORT-08 sahipleri, süreyi ve teslim paketini bu karara göre yazar.

## Ekip planıyla çelişen veya plana eklenmesi gerekenler (2026-12-10)

1. **Depo ve pano görünürlüğü:** Depo (`aarda20056-dot/fraudshield`) ve Trello panosu şu an gizli. Sunumdan önce herkese açık yapılmaları gerekiyor. Karar depo sahibi Kişi 3'e ait.
2. **Süre:** İlk sunum 21.12.2026'da. Aşama 1-5 planı bu tarihe göre sıkıştırılmalı.
3. **Sunum şablonu:** ORT-06 (rapor gözden geçirme ve sunum) slaytları hocanın şablonuyla yapılmalı.

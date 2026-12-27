# Sunum girdisi: Kişi 2 slaytlarının konuşma notları (K2-12)

Kart: K2-12 (#24), sunum akışı: ORT-06 (#66). Yazan Kişi 2. Bu dosya, sunum akışındaki 6, 7, S4 ve S5 slaytlarının konuşma notlarını ve sorulara kısa yanıtları tutar. Slayt numaraları Kişi 1'in sunum akışındandır (#245).

Ölçü: dakikada 120-130 kelime. Metin okunmaz, anlatılır. Süreler öneridir, provada ölçülür.

## 1. Konuşma notları

### Slayt 6 · Mimari: 6 katman (~1 dk 30 sn)

**Tek mesaj:** Her bileşenin hangi katmanda ne iş yaptığı belli.
**Ekranda:** aşağıdaki sade tablo. Tam çağrı şeması [`soa-layers.png`](../diagrams/soa-layers.png) projeksiyonda okunmayacak kadar yoğundur; sorulursa açılır.

| Katman | Projede |
|---|---|
| 1. İşletme alanı | Kullanıcı, aile üyesi, admin, kurum; Vue panelleri |
| 2. İş prosesi | Mesaj analizi, ihbar, aile uyarısı |
| 3. İş hizmeti | ClassifierService (gRPC), ComplaintService (SOAP), REST hizmetleri |
| 4. Altyapı hizmetleri | Kimlik doğrulama, link-check, bildirim, denetim kaydı |
| 5. Bileşen gerçekleme | Python ve Node.js kodu |
| 6. Operasyonel bileşenler | MongoDB, model dosyası, Google Safe Browsing, kurum simülasyonu |

> Projeyi derste gördüğümüz altı katmana göre kurduk. En üstte işletme alanı var: kullanıcı, aile üyesi, admin ve kurum, bir de kullandıkları Vue panelleri.
>
> İkinci katman iş prosesi. Üç sürecimiz var: mesaj analizi, ihbar ve aile uyarısı. Bu süreçleri gateway yürütüyor; hangi hizmetin hangi sırayla çağrılacağına o karar veriyor.
>
> Üçüncü katmanda iş hizmetleri var. Mesajı sınıflandıran servise gRPC ile, ihbarı alan servise SOAP ile gidiyoruz. Dördüncü katman ortak ihtiyaçları karşılıyor: kimlik doğrulama, bağlantı denetimi, bildirim ve denetim kaydı.
>
> Beşinci katman bu hizmetleri gerçekleyen Python ve Node.js kodu. Altıncıda ise kodun dayandığı bileşenler var: MongoDB, model dosyası, Google Safe Browsing ve kurumun simülasyonu.
>
> Bir servis tek katmana sıkışmak zorunda değil. Gateway bunun örneği: süreci yönetirken ikinci, kimlik doğrularken dördüncü katmanda. Bu ayrımın kazancını şöyle görüyoruz: modeli değiştirdiğimizde, sözleşme aynı kaldığı sürece ön yüze ve ihbar sürecine dokunmuyoruz.

**Geçiş cümlesi:** "Şimdi tek bir mesajın bu katmanlardan nasıl geçtiğine bakalım."
**Kaynak:** [`soa-report.md`](../soa-report.md) §2, [`soa-layers.md`](../soa-layers.md) §1-§3.

### Slayt 7 · Bir analizin yolculuğu (~1 dk)

**Tek mesaj:** Tek istek, beş adım; her adım kendi katmanında.
**Ekranda:** [`analysis-flow-slide.png`](../diagrams/analysis-flow-slide.png).

> Kullanıcı mesajı yapıştırıp düğmeye bastığında gateway'e tek bir REST isteği gidiyor. Gerisi beş adım.
>
> Önce gateway mesajı gRPC ile modele gönderiyor. Mesajda bağlantı varsa link-check servisine soruyor; o da gerekirse Google Safe Browsing'e gidiyor. Sonra gönderen numara daha önce ihbar edilmiş mi, ona bakıyor. Sonucu MongoDB'ye yazıyor. Risk yüksekse aile üyesine haber veriyor.
>
> Puanı son hâline gateway getiriyor. Model düşük puan verse bile bağlantı zararlıysa puan en az yetmişe çıkıyor.
>
> Gerekmeyen adım çalışmıyor: bağlantı yoksa bağlantı denetimi de yok. Çalışan adımları ve sürelerini uygulamadaki Teknik ayrıntı panelinde görebilirsiniz.

**Kaynak:** [`analysis-flow.md`](../analysis-flow.md), [`soa-report.md`](../soa-report.md) §7, [`10-live-analysis-steps.txt`](../evidence/gateway/10-live-analysis-steps.txt).

### Slayt S4 · Hazır API: Google Safe Browsing (~45 sn)

**Tek mesaj:** Bağlantı denetiminde Google'ın hazır hizmetini, ayrı bir servisin arkasında kullanıyoruz.
**Ekranda:** [`01-live-match.txt`](../evidence/safe-browsing/01-live-match.txt) içinden iki satır: ilk analiz `safe_browsing`, 481 ms; ikinci analiz `blacklist`, 7 ms.

> Hazır API olarak Google Safe Browsing'i kullandık. Gateway Google'ı doğrudan çağırmıyor, link-check servisine soruyor. API anahtarı da yalnız orada duruyor.
>
> link-check önce kendi kara listemize, sonra önbelleğe, en son Google'a bakıyor. Ekranda Google'ın kendi test adresiyle yaptığımız gerçek çağrı var. İlk analizde yanıt Google'dan, 481 milisaniyede geldi. Aynı adresi tekrar sorduğumuzda kara listeden 7 milisaniyede yanıt aldık.
>
> Google'a ulaşamazsak bağlantıya "temiz" demiyoruz, "bilinmiyor" diyoruz.

**Kaynak:** [`soa-report.md`](../soa-report.md) §6.

### Slayt S5 · Hata ve dayanıklılık (~45 sn)

**Tek mesaj:** Bir servis çökünce ne olacağı önceden belli.
**Ekranda:**

| Durum | Kullanıcı ne görür | Kayıt |
|---|---|---|
| Model kapalı | 503 | Yazılmaz |
| Model yanıt vermiyor | 504 | Yazılmaz |
| Bağlantı denetimi kapalı | Sonuç gelir, bağlantı "bilinmiyor" | Yazılır |
| Kurum kapalı | 502, sonra "Tekrar gönder" | İhbar `failed` |

> Servisleri çalışırken tek tek durdurup ne olduğuna baktık.
>
> Model olmadan analiz olmaz. Kapalıysa 503, iki saniyede yanıt vermezse 504 dönüyoruz ve veritabanına yarım kayıt yazmıyoruz. Bağlantı denetimi ve bildirim ise yardımcı adımlar; onlar çökerse kullanıcı sonucunu yine alıyor.
>
> Kurum servisi kapalıysa ihbar kaybolmuyor. "Gönderilemedi" diye kaydediyoruz, kullanıcı tek düğmeyle yeniden gönderiyor. Aynı referans numarası kullanıldığı için kurumda ikinci bir kayıt açılmıyor.

**Kaynak:** [`error-mapping-real.md`](../evidence/gateway/10-error-mapping/error-mapping-real.md), gerçek model ve canlı Safe Browsing ile, 2026-12-20.

**Süre daralırsa:** Slayt 6'da beşinci, slayt 7'de üçüncü paragraf atlanır.

## 2. Olası sorular

| Soru | Kısa yanıt | Gösterilecek yer |
|---|---|---|
| Gateway tek başına çökerse? | Ön yüz hiçbir servise ulaşamaz, çünkü tek giriş noktası odur. Projede tek kopya çalışıyor; bu bir sınır. | `docker-compose.yml` |
| "Mimariye uygun API" ne demek? | Ayrı bir API değil. Yazdığımız ve kullandığımız API'lerin doğru katmana oturması. | [`instructor-answers.md`](../instructor-answers.md), slayt 7 |
| Risk seviyesini neden model değil gateway veriyor? | Eşik bir iş kuralı. Admin panelinden değişir, modeli yeniden eğitmek gerekmez. | Admin → Ayarlar |
| İstekler nasıl izleniyor? | REST ve SOAP çağrılarında aynı `X-Request-Id`, gRPC çağrısında `message_id` loglarda görünür. | [`request-tracing.txt`](../evidence/gateway/11-request-tracing/request-tracing.txt) |
| Yetki nasıl denetleniyor? | 15 dakikalık JWT, `roles` koleksiyonundan okunan 26 izin. Başkasının kaydı istenirse 404 döner. | [`soa-report.md`](../soa-report.md) §5.2 |
| Safe Browsing ücretli mi? | Kullandığımız sürüm ticari olmayan kullanım için. Ürün ticarileşirse değişmesi gerekir; değişiklik yalnız link-check'i etkiler. | [`soa-report.md`](../soa-report.md) §6 |

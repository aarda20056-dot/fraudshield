# Sunum girdisi: Kişi 5 slaytlarının konuşma notları (ORT-06 / ORT-07)

Kartlar: ORT-06 (#66), ORT-07 (#67). Yazan Kişi 5. Bu dosya, [`sunum-akisi.md`](../delivery/sunum-akisi.md) içindeki **Slayt 4**, **Slayt 5 (Canlı demo)**, **Slayt 11 (Sınırlar)** ve NoSQL sunumundaki **Slayt N2** katkısının konuşma notlarını ve olası hoca sorularına kısa yanıtları tutar.

Ölçü: dakikada 120-130 kelime. Metin okunmaz, anlatılır. Süreler öneridir, provada ölçülür.

## 1. Konuşma notları

### Slayt 4 · Çözüm: üç adımda koruma (~1 dk)

**Tek mesaj:** Şüpheli mesajı yapıştır, nedeni anlaşılır biçimde gör, tek tıkla yakınını uyar ve kurum simülasyonuna ihbar et.
**Ekranda:** Canlı kipte çalışan ön yüz görüntüleri — [`S4-canli-kip.png`](../evidence/frontend/real-gateway/S4-canli-kip.png) ve [`S6-analiz-teknik-ayrinti.png`](../evidence/frontend/real-gateway/S6-analiz-teknik-ayrinti.png) *(yeni panel tasarımı PR `#259` birleştikten sonra `docs/frontend/evidence/k3-14-mesaj-kontrol-dark.png` ve `docs/frontend/evidence/k3-14-sonuc-dark.png` alternatif olarak kullanılabilir)*.

> Biz kullanıcıya sadece bir skor vermiyoruz; üç adımda anlaşılır bir koruma sunuyoruz.
>
> Ön yüzümüz altı katmanın **1. İşletme alanı** katmanında çalışıyor. Vue 3, Vuetify 4, Pinia ve Vue Router 5 ile geliştirdik. Ön yüz mikroservislere ya da veritabanına asla doğrudan bağlanmıyor; tüm istekler yalnızca gateway REST API'sine gidiyor.
>
> Birinci adımda kullanıcı şüpheli mesajı yapıştırıyor. İkinci adımda sistem risk puanını, Türkçe açıklamasını ve vurgulanan ifadeleri gösteriyor; bağlantılar güvenlik gereği tıklanamaz düz metin olarak basılıyor. Üçüncü adımda risk yüksekse yakınlara gizlilik korumalı uyarı gidiyor ve kullanıcı isterse mesajı kurum simülasyonuna ihbar edebiliyor.
>
> Yaşlı ve teknolojiyle az ilgili kullanıcılar için daha büyük yazı seçeneği, renk + ikon + metinle risk gösterimi, ekran okuyucu için tekil canlı durum bölgesi ve klavyeyle tam gezinti ekledik.

**Geçiş cümlesi:** "Şimdi bu üç adımı canlı yığında, gerçek servislerle görelim."
**Kaynak:** [`soa-k5.md`](../report/soa-k5.md) §1-§3, [`screens.md`](../frontend/screens.md) §1, [`S4-Gercek-Gateway-Ag-Kaydi.md`](../evidence/frontend/real-gateway/S4-Gercek-Gateway-Ag-Kaydi.md).

### Slayt 5 · Canlı demo geçiş ve sahne notları (`D0–D6`, 6–8 dk)

**Konuşmacı:** Kişi 5 (ekranı kullanan) + Kişi 3 (aile/kurum simülasyonu ve terminal komutu).
**Ön koşul:** [`demo-checklist.md`](../demo-checklist.md) maddelerinin tamamı yeşil olmalı; ilk kurulum sırası **C0** (`mongo` → tam `seed` → bütün servisler, `docker-compose.demo.yml`).

| Durak | Ekranda gösterilen | Vurgulanacak nokta | Teknik ayrıntı / yedek |
|---|---|---|---|
| **D0** | Üst çubuk + `GET /health` | Yeşil **"Canlı kip"** rozeti; `real`, `live`, `VITE_USE_MOCKS=false` | Sahte kipe asla düşülmez |
| **D1** | `/family` → Mailpit → 2. tarayıcı | Grup kurma, davet, kabul (`guardian`); yanıtta davet belirteci yok | İki ayrı tarayıcı oturumu |
| **D2** | `/analyze` (`M-SAFE` / `M1`) | `sender: +905550000123`, vurgulanan ifadeler, tıklanamaz link sonucu | `steps[]`, `modelVersion`, `links[].source` |
| **D3** | Mailpit + 2. tarayıcı zili | Gizlilik gereği yakına giden uyarıda **"Mesaj metni paylaşılmadı"** | 30 sn içinde zil güncellemesi |
| **D4** | **"İhbar et"** → ihbar detayı | `CMP-<yıl>-<8 karakter>` (`received`), kurum **simülasyonu** uyarısı | `rawSoapEnvelope` (ham SOAP XML) |
| **D5** | Terminal → `advance-status.js` | 60 sn durum eşitleme beklenirken WSDL ve tekrar koruması anlatılır | Durum `in_review`, kullanıcıya bildirim |
| **D6** | `/admin/stats` (`demo.admin`) | Tam `seed` (`50.000` mesaj) ile dolu 4 grafik | `"Kaynak:"` pipeline satırı ve **"Tablo olarak göster"** |

**Hazır yapıştırma girdileri:** `M-SAFE` (`+905550000123` + Google Safe Browsing test adresi), `M1`–`M3` ([`integration-scenario.md`](../integration-scenario.md)) ve `D1`–`D7` ([`demo-set-v1.md`](../../services/ml-service/reports/demo-set-v1.md)). Canlıda elle yazılmaz, panodan yapıştırılır.
**Sorun çıkarsa:** İlgili konteyner yeniden başlatılır ([`demo-checklist.md`](../demo-checklist.md) §2); salon interneti giderse telefon bağlantısına geçilir, o da yoksa gerçek servislerle çekilmiş yedek video oynatılır.
**Kaynak:** [`demo-script.md`](../demo-script.md), [`demo-checklist.md`](../demo-checklist.md), [`k3-demo.md`](k3-demo.md).

### Slayt 11 · Sınırlar ve gelecek (Kişi 5 maddesi)

**Tek mesaj:** Bilinçli güvenlik dengelerini ve sonraki adımda yapacağımız doğrulamaları açıkça söylüyoruz.

> Ön yüz tarafında iki açık sınırımız var. İlki, yenilemeye dayanıklı oturum için belirteçleri `localStorage`'da tutuyoruz. Bu riski azaltmak için uygulamada `v-html`'i tamamen yasakladık, tüm bağlantıları tıklanamaz düz metin yaptık ve çıkışta bütün Pinia depolarını sıfırlayıp geç dönen yanıtları eliyoruz. Sonraki sürümde `HttpOnly` ve `SameSite` çerez akışına geçilebilir. İkincisi, erişilebilirliği otomatik testlerle ve tarayıcıda doğruladık ama gerçek ekran okuyucu (NVDA/VoiceOver) ve Safari/Firefox çapraz tarayıcı testlerini henüz yapmadık.

**Kaynak:** [`soa-k5.md`](../report/soa-k5.md) §2 ve §5.

### Slayt N2 · NoSQL sunumu: Aggregation pipeline ↔ grafik (Kişi 5 katkısı, ~30 sn)

**Tek mesaj:** Yönetim panosu hiçbir istatistiği ön yüzde hesaplamaz; dört MongoDB aggregation pipeline'ını doğrudan çizer.
**Ekranda:** [`00-admin-stats.png`](../evidence/mongo/10-stats-mapping/screens/00-admin-stats.png) (grafik ve **"Tablo olarak göster"** görünümü).

> Yönetim panosunda dört görsel var: genel özet kutucukları, haftalık kategori grafiği, en çok ihbar edilen numaralar ve zararlı alan adları. Ön yüz bu sayıların hiçbirini yeniden hesaplamaz; her biri doğrudan ilgili REST ucundan, o da MongoDB aggregation pipeline'ından gelir. Her kartın altında kesin `"Kaynak: koleksiyon → pipeline → uç"` satırı yer alır. Grafik canvas'ını ekran okuyucular okuyamadığı için her kartta **"Tablo olarak göster"** anahtarı bulunur.

**Kaynak:** [`stats-mapping.md`](../nosql/stats-mapping.md), [`10-stats-mapping/README.md`](../evidence/mongo/10-stats-mapping/README.md) (4/4 eşleşme).

## 2. Olası sorular (Kişi 5)

| Soru | Kısa yanıt | Gösterilecek yer |
|---|---|---|
| Ön yüz mikroservislere doğrudan bağlanıyor mu? | Hayır. Tüm HTTP çağrıları Axios servis katmanından yalnız gateway'e (`:8080/api/v1` ve `/health`) gider | `frontend/src/services/api.js`, [`soa-k5.md`](../report/soa-k5.md) §1.1 |
| Belirteçleri `localStorage`'da tutmak XSS riski yaratmaz mı? | Bilinçli bir kısıt; `v-html` yasak, linkler tıklanamaz düz metin, çıkışta tüm depolar sıfırlanıyor. Gelecek adımda `HttpOnly` çerez | [`soa-k5.md`](../report/soa-k5.md) §5 |
| Eşzamanlı iki istek `401` alırsa ne olur? | Tek bir `POST /auth/refresh` vaadi paylaşılır, yeni belirteç gelince özgün istekler yinelenir; başarısızsa oturum temizlenip `/login`'e dönülür | `frontend/src/services/api.js` |
| Kullanıcı çıkış yaparken eski bir istek geç dönerse? | `createRequestGuard()` kuşak sayacı tüm kullanıcı kapsamlı Pinia depolarında geç yanıtı ve hatayı yeni oturumu ezmeden eler | `frontend/src/stores/requestGuard.js` |
| Yaşlı ve engelli kullanıcılar için ne yaptınız? | Kalıcı `Daha büyük yazı` seçeneği, renk+ikon+metin risk gösterimi, tekil `aria-live` duyuru bölgesi, tablo/kart geçişi ve klavye gezintisi | [`screens.md`](../frontend/screens.md), `AnalyzeView.vue` |
| Grafiklerdeki değerler nasıl doğrulanıyor? | Ön yüz hesap yapmaz; dört uç, ağ yanıtı ve `mongosh` çıktısı 4/4 eşleşiyor, her kartta pipeline adı yazılı | [`stats-mapping.md`](../nosql/stats-mapping.md), [`10-stats-mapping/README.md`](../evidence/mongo/10-stats-mapping/README.md) |

# Kişi 3 — SOAP ve bildirim

## [K3-01] complaint.wsdl sözleşmesi: ComplaintService, iki operasyon, Fault

- **Aşama:** Aşama 0 – Kurulum ve sözleşmeler
- **Sorumlu:** Kişi 3
- **İster:** SOAP ile iletişim
- **Bağımlılık:** ORT-01 (depo iskeleti); Kişi 2 (complaints uçlarının alanları)

Kurumların herkese açık bir ihbar servisi olmadığı için kurum tarafını ekip simüle eder (simülasyonun kabulü ORT-03'te hocaya sorulan açık sorudur); ama sözleşme gerçektir: elle yazılmış WSDL ve gerçek SOAP zarfı. contracts/wsdl/complaint.wsdl dosyasında ComplaintService'i document/literal wrapped biçeminde ve SOAP 1.1 bağlamasıyla tanımla; operasyonlar CreateComplaint ve GetComplaintStatus, hata gövdesi ComplaintFault {code, message}. 6 katman tablosunda ComplaintService 'İş hizmeti' katmanındadır. clientReferenceNo çift ihbarı önleyen anahtardır: aynı değerle gelen ikinci istek yeni kayıt açmaz, ilk complaintNo'yu döner; gateway'in failed kalan bir ihbarı aynı referansla yeniden deneyebilmesi buna dayanır. Bu aşamada çalışan servis gerekmez; dosya yalnızca SoapUI'a aktarılarak doğrulanır.

**Yapılacaklar**

- [ ] Hedef ad alanını urn:fraudshield:complaint:v1 olarak, biçemi document/literal wrapped ve SOAP 1.1 olarak sabitle; sarmalayıcı öğe adları operasyon adlarıyla harfi harfine aynı olsun (CreateComplaint, CreateComplaintResponse, GetComplaintStatus, GetComplaintStatusResponse)
- [ ] types bölümünde XSD'yi yaz: CreateComplaint {clientReferenceNo, reportedNumber, messageText, category, reporterId} → CreateComplaintResponse {complaintNo, status, receivedAt}; GetComplaintStatus {complaintNo} → GetComplaintStatusResponse {status, updatedAt}
- [ ] Kısıtları tanımla: status için xsd:enumeration (RECEIVED, IN_REVIEW, RESOLVED, REJECTED); complaintNo için CMP-<yıl>-<8 karakter> biçimini xsd:pattern ile (CMP-[0-9]{4}-[A-Z0-9]{8}); receivedAt ve updatedAt xsd:dateTime; zorunlu alanlar minOccurs=1; messageText ve clientReferenceNo için en çok uzunluk; category scam_categories slug değerini taşıyan xsd:string (gateway en yüksek ağırlıklı tetikleyicinin categorySlug değerini, tetikleyici yoksa other gönderir); reporterId kişisel veri içermeyen kullanıcı kimliği
- [ ] ComplaintFault {code, message} öğesini tanımla ve iki operasyona da wsdl:fault olarak bağla; code değerlerini sabitle: INVALID_REQUEST ve COMPLAINT_NOT_FOUND (soap:Client), INTERNAL_ERROR (soap:Server)
- [ ] message, portType, binding ve service (ComplaintService) bölümlerini yaz, her operasyona soapAction ver; soap:address geliştirmede http://localhost:8001/complaint, compose ağında http://complaint-soap:8001/complaint olacağını not et
- [ ] clientReferenceNo kuralını (aynı referans → aynı complaintNo, yeni kayıt yok) wsdl:documentation içine yaz
- [ ] WSDL'i SoapUI'a aktar; iki operasyonun örnek istek ve yanıt zarflarını ve bir ComplaintFault zarfını docs/soap-examples.md dosyasına koy
- [ ] Kişi 2 ile eşleme tablosunu çıkar: complaints alanları ↔ WSDL alanları (complaints.reportedNumber alanını Kişi 2 yazar) ve durumlar (RECEIVED→received, IN_REVIEW→in_review, RESOLVED→resolved, REJECTED→rejected; pending ve failed yalnızca gateway tarafında, failed = kurum servisine ulaşılamadı); WSDL'i ve tabloyu ORT-02 sözleşme toplantısına getir

**Teslim ölçütü:** complaint.wsdl SoapUI'a hatasız aktarılıyor ve iki operasyon için örnek istek üretiliyor; complaintNo deseni ve dört kurum durumu XSD'de tanımlı; docs/soap-examples.md içinde 2 istek, 2 yanıt ve 1 ComplaintFault zarfı var; alan ve durum eşleme tablosu PR'da Kişi 2 tarafından onaylandı.

## [K3-02] Bildirim, family ve notifications sözleşmelerini çıkar

- **Aşama:** Aşama 0 – Kurulum ve sözleşmeler
- **Sorumlu:** Kişi 3
- **İster:** 6 katmanlı SOA tasarımı; Mimariye uygun API
- **Bağımlılık:** ORT-01 (depo iskeleti); Kişi 2 (OpenAPI taslağı, 6 katman tablosu taslağı); Kişi 4 (şema taslağı); Kişi 5 (ekran listesi)

Bildirim servisinin dahili sözleşmesini ve gateway'de senin yazacağın family ile notifications modüllerinin uç ayrıntılarını bu kartta yazıya dökersin. Dahili uç POST /internal/notifications {eventType, userId, payload}, yanıtı {notificationIds[], recipientCount}; gateway familyNotified değerini recipientCount > 0 kuralıyla hesaplar. Üç olay vardır: HIGH_RISK_DETECTED, FAMILY_INVITE, COMPLAINT_STATUS_CHANGED; alıcıyı çağıran taraf değil bildirim servisi belirler ve notifications kaydını (readAt dahil) yalnızca o yazar, gateway_rw bu koleksiyonu yalnız okur. Ayrı tercih, davet ya da geçmiş koleksiyonu yoktur: tercihler users.preferences içinde, üyeler ve davetler family_groups içinde gömülüdür. Çıktı docs/notification-contract.md belgesi ile Kişi 2'nin OpenAPI dosyasına ve Kişi 4'ün şema taslağına verdiğin girdidir.

**Yapılacaklar**

- [ ] Üç olayın payload alanlarını örnek JSON'la yaz: HIGH_RISK_DETECTED {messageId, riskScore, riskLevel, label}, FAMILY_INVITE {groupId, email, token}, COMPLAINT_STATUS_CHANGED {complaintId, complaintNo, status}; yanıt gövdesini {notificationIds[], recipientCount} olarak ve familyNotified = recipientCount > 0 kuralını belgeye koy
- [ ] Alıcı kuralını olay başına yaz: HIGH_RISK_DETECTED → kullanıcının gruplarındaki guardian üyeler (userId'nin protected olduğu family_groups belgeleri; alıcı yoksa recipientCount 0); FAMILY_INVITE → payload.email; COMPLAINT_STATUS_CHANGED → userId'nin kendisi
- [ ] notifications kaydının alanlarını yaz: userId (alıcı; FAMILY_INVITE'ta hesabı olmayan davetli için boş kalır, adres payload.email'dedir), eventType, channel (email | in_app), status (queued | sent | failed), attempts, nextAttemptAt, readAt, payload; kayıt ve e-posta mesaj metnini taşımaz
- [ ] Okundu işaretinin dahili uçlarını belgeye yaz: PATCH /internal/notifications/:id/read ve POST /internal/notifications/read-all, ikisi de gövdede {userId} alır; gateway isteği bu uçlara iletir, readAt'i notification servisi yazar
- [ ] notification_templates içeriğini planla: eventType × channel başına bir belge, toplam 6 (FAMILY_INVITE in_app şablonu yalnızca davetlinin hesabı varsa kullanılır); her birinin konu satırı ve değişkenleri; davet bağlantısı ön yüzdeki /family/invites/:token rotasına gider
- [ ] family (6 uç; GET /family-alerts bu gruptadır) ve notifications (5 uç) gruplarının istek/yanıt örneklerini ve hata kodlarını (400, 401, 403, 404, 409, 502) yaz; listeler {items, page, limit, total} zarfıyla döner; GET ve PUT /users/me/notification-preferences gövdesi {email, inApp, shareMessageText}; hepsini Kişi 2'nin contracts/openapi/gateway.yaml dosyasına PR girdisi olarak ver
- [ ] Gömülü alanları Kişi 4'ün şema taslağına işle: family_groups.members[] {userId, role: protected | guardian, joinedAt}, invites[] {email, token, role, expiresAt, acceptedAt}, users.preferences {notifications{email, inApp}, shareMessageText}
- [ ] Kişi 2'nin 6 katman tablosu taslağına kendi satırlarını hocanın katman adlarıyla ver: ComplaintService (SOAP) ve family REST hizmeti → İş hizmeti; notification gönderimi → Altyapı hizmetleri; ihbar ve aile uyarısı süreçleri → İş prosesi; Mailpit ve kurum sistemi → Operasyonel bileşenler. 'SOAP'ı simüle etmek kabul mü' sorusunun ORT-03 listesinde durduğunu denetle; Kişi 5'e 30 sn'lik yoklamayı ve davet bağlantısının biçimini bildir

**Teslim ölçütü:** docs/notification-contract.md içinde 3 olayın örnek payload'ı, {notificationIds[], recipientCount} yanıtı, alıcı kuralları, kayıt alanları, 2 dahili okundu ucu ve 6 şablonun listesi var; 11 ucun istek/yanıt örnekleri Kişi 2'nin OpenAPI taslağına PR olarak girdi; gömülü alan listesi Kişi 4'ün şema taslağında; 6 katman tablosundaki Kişi 3 satırları hocanın katman adlarıyla yazılı; Kişi 2, Kişi 4 ve Kişi 5 PR'da onayladı.

## [K3-03] complaint-soap ve notification iskeletlerini sabit yanıtla kur

- **Aşama:** Aşama 1 – İskelet
- **Sorumlu:** Kişi 3
- **İster:** SOAP ile iletişim; Node.js/Vue.js ile yazılmış API
- **Bağımlılık:** K3-01, K3-02; ORT-02 (dondurulmuş sözleşmeler); Kişi 2 (docker-compose.yml, mailpit, Dockerfile kalıbı)

İki servisin en yalın çalışan halini kur. services/complaint-soap, Express üzerinde soap paketiyle gerçek WSDL'i yayımlar ve gerçek SOAP zarfı kabul eder; sahte olan yalnızca yanıttaki veridir. services/notification, POST /internal/notifications isteğini doğrular, loglar, sözleşmedeki {notificationIds[], recipientCount} biçiminde sabit yanıt döner ve Mailpit'e sabit metinli deneme e-postası atar. Bu aşamada MongoDB ve gateway kullanılmaz; her şey SoapUI ve curl ile doğrulanır. Tuzak: soap paketi istek gövdesini ham okumak ister; genel JSON ayrıştırıcıyı /complaint yolunun dışında tut ve bunu ilk curl çağrısıyla sına.

**Yapılacaklar**

- [ ] services/complaint-soap projesini başlat (express, soap, pino; soap paketinin sürümünü package.json'da sabitle); WSDL'i contracts/wsdl/complaint.wsdl dosyasından oku ve soap.listen ile /complaint yoluna bağla
- [ ] Servis nesnesini ComplaintService → port → CreateComplaint, GetComplaintStatus biçiminde yaz; adlar WSDL ile aynı olmalı. CreateComplaint CMP-<yıl>-<8 karakter> biçiminde sabit bir complaintNo ve RECEIVED döner
- [ ] Bilinmeyen complaintNo için sabit ComplaintFault {code: COMPLAINT_NOT_FOUND} fırlat ki Fault biçimi baştan görülsün; GET /health ekle
- [ ] http://localhost:8001/complaint?wsdl adresinin WSDL'i döndürdüğünü gör; SoapUI'dan ve curl ile (Content-Type: text/xml; charset=utf-8 ve SOAPAction başlığı) iki operasyonu ve Fault'u çağır; küçük bir soap.createClientAsync deneme betiğiyle Fault'un hata nesnesindeki yerini ve ham zarfı veren lastRequest, lastResponse alanlarını dene (soap paketinin sürümüne bağlı dış bilgi, doğrulanacak); komutları ve bulduğun biçimi servis README'sine yaz
- [ ] services/notification projesini başlat (express, nodemailer, pino); POST /internal/notifications gövdeyi doğrular (eventType üç değerden biri, userId, payload), 202 ile sabit {notificationIds: [sabit kimlik], recipientCount: 1} döner, geçersizse 400; GET /health ekle
- [ ] Nodemailer taşıyıcısını SMTP_HOST ve SMTP_PORT ile Mailpit'e bağla; Türkçe karakterli konu satırıyla deneme e-postası gönder ve http://localhost:8025 arayüzünde gör
- [ ] İki servis için Kişi 2'nin ortak Node Dockerfile kalıbıyla Dockerfile yaz; compose tanımlarını (complaint-soap 8001, notification 3002, healthcheck) Kişi 2'nin docker-compose.yml dosyasına, test komutlarını CI'daki kendi işine PR ile ekle
- [ ] Kişi 2 ve Kişi 5'e örnek çağrıları ve sabit yanıtları ilet; ön yüzdeki MSW sahteleri aynı alan adlarını kullansın

**Teslim ölçütü:** docker compose up sonrası http://localhost:8001/complaint?wsdl WSDL'i döndürüyor; SoapUI ve curl'den CreateComplaint sabit complaintNo, bilinmeyen numarayla GetComplaintStatus ComplaintFault dönüyor; curl ile POST /internal/notifications 202 ve {notificationIds[], recipientCount} gövdesi, geçersiz eventType 400 dönüyor; deneme e-postası Mailpit'te görünüyor; iki konteyner healthy.

## [K3-04] Etiketleme payı: ≈1.200 mesaj + 100 kalibrasyon (Kişi 1'in kartına bağlı)

- **Aşama:** Aşama 1 – İskelet
- **Sorumlu:** Kişi 3
- **İster:** Destek
- **Bağımlılık:** Kişi 1 (etiketleme kartı: kılavuz, bölüştürme, kappa hesabı)

Veri etiketleme tek bir iştir ve sahibi Kişi 1'dir; bu kart yalnızca o işin sana düşen payını izler ve Kişi 1'in etiketleme kartına bağlıdır: kılavuz, bölüştürme ve kappa hesabı oradadır, burada yeniden tanımlanmaz. 100 kalibrasyon mesajı ≈2.500 spam mesajlık havuzun içinden ayrılır, kalan ikiye bölünür; sana ≈1.200 mesaj ve Kişi 1 ile ortak 100 kalibrasyon mesajı düşer (havuzun gerçek sayısı veri setine bağlıdır, doğrulanacak). Etiketleme docs/labeling-guide.md kılavuzuna göre yapılır; dosya sütunları sample_id, text, label; label yalnızca normal, advertisement ya da fraud olabilir. Hedef kalibrasyon kümesinde Cohen kappa ≥ 0,70; training_samples koleksiyonuna aktarımı yalnız Kişi 1 yapar, sen dokunmazsın.

**Yapılacaklar**

- [ ] docs/labeling-guide.md kılavuzunun dondurulmuş sürümünü oku; belirsiz bulduğun kuralları ve örnekleri kalibrasyondan önce Kişi 1'e yazılı ilet
- [ ] 100 kalibrasyon mesajını Kişi 1 ile konuşmadan, bağımsız etiketle ve dosyanı teslim et
- [ ] Kişi 1'in hesapladığı kappa sonucunu birlikte incele; uyuşmayan mesajları tek tek konuşun, kılavuza eklenecek sınır örneklerine katkı ver; kappa 0,70'in altındaysa Kişi 1'in kartındaki yeniden etiketleme turuna katıl
- [ ] Kendi payını (≈1.200 mesaj) 200'lük partiler halinde etiketle; her parti sonunda dosyanın yedeğini ekip içi paylaşım alanına koy (veri seti lisansı izin verene dek etiketleme dosyaları git'e girmez) ve Kişi 1'in koyduğu ara tarihte ilerlemeni bildir
- [ ] Emin olamadığın satırlarda kılavuzdaki kuralı uygula ve bu satırları Kişi 1'in karar oturumuna getir; oturumdan sonra dosyanda boş label kalmasın
- [ ] Öz tutarlılık denetimi yap: ilk partiden rastgele 50 mesajı birkaç gün sonra etiketleri görmeden yeniden etiketle, uyum oranını Kişi 1'e bildir
- [ ] Teslimden önce biçim denetimi betiği çalıştır: boş label yok, yalnızca üç değer (normal, advertisement, fraud), sample_id benzersiz, satır sayısı payınla aynı
- [ ] Dosyalarını (part_k3.csv, calibration_k3.csv) Kişi 1'in belirlediği services/ml-service/data/labeling/ klasörüne ekip içi paylaşımla teslim et (lisans izin verene dek git'e girmez); etiketlerken gördüğün sık dolandırıcılık kalıplarını (kargo, banka, e-Devlet, ödül) Kişi 1'in kalıp listesine ve kendi bildirim şablon metinlerine girdi olarak not et

**Teslim ölçütü:** ≈1.200 mesajlık pay ve 100 kalibrasyon mesajı sample_id, text, label sütunlarıyla teslim edildi; biçim denetimi betiği 0 boş ve 0 geçersiz etiket raporluyor; kalibrasyon kümesinde Cohen kappa ≥ 0,70 (hesap Kişi 1'in etiketleme kartında); 50 mesajlık öz tutarlılık oranı Kişi 1'e bildirildi.

## [K3-05] complaint-soap iş mantığı: kayıt, ComplaintFault, durum zamanlayıcısı

- **Aşama:** Aşama 2 – Çekirdek özellikler
- **Sorumlu:** Kişi 3
- **İster:** SOAP ile iletişim; NoSQL 5: CRUD
- **Bağımlılık:** K3-03; Kişi 4 (institution_complaints doğrulayıcısı ve indeksleri)

Kurum servisini sabit yanıttan çıkar: gelen ihbarı doğrula, fraudshield veritabanındaki institution_complaints koleksiyonuna yaz, CMP-<yıl>-<8 karakter> biçiminde benzersiz complaintNo üret ve durum sorgusuna gerçek kayıttan yanıt ver. Kurum tarafı yalnızca bu koleksiyonu kullanır; sayaç ya da geçmiş için ikinci koleksiyon açılmaz. Hatalar düz metin ya da HTTP 500 olarak değil, WSDL'deki ComplaintFault ayrıntısını taşıyan SOAP Fault olarak döner. Aynı clientReferenceNo ile gelen ikinci istek ilk kaydın complaintNo değerini döndürür; böylece gateway failed kalan bir ihbarı güvenle yeniden deneyebilir. Kurum tarafında durum zamanlayıcıyla ilerler (STATUS_STEP_SECONDS, varsayılan 60): RECEIVED → IN_REVIEW → RESOLVED; demo için ayrıca elle ilerletme betiği vardır.

**Yapılacaklar**

- [ ] MongoDB bağlantısını ortam değişkeninden kur (veritabanı fraudshield) ve koleksiyona resmî mongodb sürücüsüyle tek bir veri katmanından (src/repository.js) eriş; kurum dış bir sistemdir, packages/db-models kullanılmaz (decisions §13.7); complaintNo ve clientReferenceNo benzersiz indekslerinin Kişi 4'ün init betiğiyle geldiğini mongosh getIndexes() çıktısında gör
- [ ] CreateComplaint doğrulamasını yaz: zorunlu alanlar, messageText uzunluğu, reportedNumber biçimi, boş olmayan category; ihlalde INVALID_REQUEST kodlu Fault
- [ ] complaintNo üret: CMP-<yıl>-<8 karakter> (crypto ile rastgele, büyük harf ve rakam); benzersiz indeks çakışırsa yeniden üret. Belge sayarak numara verme, eşzamanlı isteklerde çakışır
- [ ] Tekrarlanan clientReferenceNo için yeni kayıt açma: yinelenen anahtar hatasını yakala, var olan kaydı okuyup aynı complaintNo, status ve receivedAt değerlerini dön
- [ ] GetComplaintStatus: kayıt varsa status ve updatedAt döner; yoksa COMPLAINT_NOT_FOUND kodlu Fault
- [ ] Fault üreten tek yardımcı fonksiyon yaz (code, message, Client ya da Server) ve bütün hataları bundan geçir; beklenmeyen hatalar INTERNAL_ERROR olur, iç ayrıntı sızmaz. Her isteği gateway'den gelen requestId ile logla; ham zarf yalnızca debug düzeyinde ve messageText kısaltılmış olarak yazılsın
- [ ] Durum zamanlayıcısını yaz: STATUS_STEP_SECONDS (varsayılan 60) süresi dolan kayıtları RECEIVED → IN_REVIEW → RESOLVED sırasıyla bir adım ilerletir ve updatedAt'i günceller; RESOLVED ve REJECTED kayıtlara dokunmaz; değişkeni .env.example dosyasına ve compose tanımına ekle
- [ ] Elle ilerletme betiğini yaz (services/complaint-soap/scripts/advance-status.js <complaintNo> [status]): kaydı bir sonraki duruma ya da verilen duruma (REJECTED dahil) alır; demo ve testler zamanlayıcıyı beklemeden bununla ilerler, REJECTED yolu bu betikle gösterilir
- [ ] Birim testlerini yaz (en az 8): geçerli istek, eksik alan, tekrarlanan clientReferenceNo, aynı referansla eşzamanlı iki istek, bilinmeyen complaintNo, zamanlayıcıyla ilerleme, betikle REJECTED, beklenmeyen hata

**Teslim ölçütü:** SoapUI'dan oluşturulan ihbar mongosh'ta institution_complaints içinde CMP-<yıl>-<8 karakter> biçimli complaintNo ile görünüyor; aynı clientReferenceNo ile ikinci çağrı aynı complaintNo'yu veriyor ve koleksiyonda tek belge var; eksik alan INVALID_REQUEST, bilinmeyen numara COMPLAINT_NOT_FOUND kodlu ComplaintFault dönüyor; STATUS_STEP_SECONDS=5 ile status zamanlayıcıyla RECEIVED'dan RESOLVED'a ilerliyor; elle ilerletme betiği bir kaydı REJECTED yapıyor ve GetComplaintStatus bunu dönüyor; en az 8 birim testi geçiyor.

## [K3-06] notification çekirdeği: şablon, alıcı, email + in_app, yeniden deneme

- **Aşama:** Aşama 2 – Çekirdek özellikler
- **Sorumlu:** Kişi 3
- **İster:** Node.js/Vue.js ile yazılmış API; Mimariye uygun API; NoSQL 5: CRUD
- **Bağımlılık:** K3-03; Kişi 4 (notifications, notification_templates, family_groups, users modelleri ve seed)

Bildirim servisinin asıl işini yaz: olay gelince alıcıyı bul, users.preferences'e göre kanalı seç, şablonu notification_templates koleksiyonundan okuyup doldur, notifications kaydını yaz, gönder ve çağırana {notificationIds[], recipientCount} dön. 6 katman tablosunda notification gönderimi 'Altyapı hizmetleri' katmanındadır. Kanallar yalnızca email (Nodemailer → Mailpit) ve in_app; in_app ayrı gönderim gerektirmez, kayıt gateway üzerinden ön yüze ulaşır. Başarısız e-posta kaydın üstündeki attempts ve nextAttemptAt alanlarıyla en çok 3 kez denenir; ayrı kuyruk ya da işçi altyapısı kurulmaz. notifications koleksiyonunu (readAt dahil) yalnızca bu servis yazar. Uyarının kendisi zarar vermemeli: kayıt ve e-posta mesaj metnini ve şüpheli linki taşımaz, yalnızca risk özetini ve ne yapılacağını söyler.

**Yapılacaklar**

- [ ] Alıcı çözümlemeyi yaz: HIGH_RISK_DETECTED için kullanıcının gruplarındaki guardian üyeler (userId'nin protected olduğu family_groups belgelerinde members[].role = guardian), FAMILY_INVITE için payload.email, COMPLAINT_STATUS_CHANGED için userId'nin kendisi
- [ ] Tercih süzgecini yaz: alıcının users.preferences.notifications {email, inApp} değerinde kapalı olan kanal için kayıt oluşturma (inApp alanı in_app kanalının karşılığıdır); tercih yoksa iki kanal da açık sayılır; FAMILY_INVITE e-postası tercihe bakılmadan gider, davetlinin hesabı varsa in_app kaydı da açılır
- [ ] Şablonu eventType + channel ile notification_templates'ten oku ve Handlebars ile doldur (yalnızca çift süslü, kaçışlı yer tutucu); 6 şablonun Türkçe içeriğini Kişi 4'ün seed betiğine ver; şablon yoksa kayıt failed olur ve loglanır
- [ ] Her alıcı × kanal için notifications belgesi yaz: email queued başlar, in_app doğrudan sent; aynı olay (eventType + payload'daki messageId, token ya da complaintId + status), alıcı ve kanal için kayıt zaten varsa yenisini yazma (upsert + $setOnInsert), var olanın kimliğini kullan
- [ ] Yanıtı kur: 202 ile {notificationIds[], recipientCount}; recipientCount kanal değil tekil alıcı sayısıdır, alıcı yoksa ya da bütün kanalları kapalıysa 0 döner (gateway familyNotified = recipientCount > 0 hesaplar); yanıt e-posta gönderimini beklemez; her isteği gateway'den gelen X-Request-Id değeriyle (requestId) logla
- [ ] E-posta gönderimini yaz: gönderen adı, UTF-8 konu, html ve düz metin gövde; başarıda status = sent. Şablon metinleri yaşlı bir aile bireyinin anlayacağı dilde ve tek net tavsiyeyle yazılır (linke tıklamayın, uygulamayı açın); mesaj metni ve link e-postaya girmez
- [ ] Yeniden denemeyi yaz: hatada attempts artar ve nextAttemptAt ileri alınır (1 dk, 5 dk); 30 sn'lik zamanlayıcı zamanı gelen queued kayıtları yeniden dener; attempts 3'e ulaşınca status = failed ve son hata nedeni saklanır
- [ ] Dahili okundu uçlarını yaz: PATCH /internal/notifications/:id/read ve POST /internal/notifications/read-all gövdedeki {userId} ile yalnızca o alıcının in_app kayıtlarında readAt yazar; başkasının kaydı 404
- [ ] Birim testlerini yaz (alıcı seçimi, tercih süzgeci, şablon doldurma, yanıt gövdesi, deneme sayacı, okundu uçları) ve Mailpit'i durdurup açarak yeniden denemeyi elle dene

**Teslim ölçütü:** curl ile gönderilen HIGH_RISK_DETECTED olayı seed'deki bir grubun guardian üyesi için bir in_app (sent) ve bir email kaydı oluşturuyor, yanıt iki kimlikli notificationIds ve recipientCount 1 taşıyor, Türkçe e-posta Mailpit'te görünüyor; grubu olmayan kullanıcı için recipientCount 0 dönüyor; e-posta kanalı kapalı guardian için email kaydı oluşmuyor; aynı olay iki kez gelince tek kayıt kalıyor; curl ile dahili okundu ucu readAt'i dolduruyor; Mailpit kapalıyken kayıt queued kalıp attempts artıyor, açılınca sent oluyor, 3 başarısız denemede failed; şablon metni mongosh ile değiştirilince kod değişmeden yeni metin gidiyor.

## [K3-07] Gateway family modülü: grup, e-posta daveti, token ile kabul

- **Aşama:** Aşama 2 – Çekirdek özellikler
- **Sorumlu:** Kişi 3
- **İster:** Node.js/Vue.js ile yazılmış API; NoSQL 3: En az 2 iç içe koleksiyon; NoSQL 5: CRUD
- **Bağımlılık:** K3-02, K3-06; Kişi 2 (gateway iskeleti, auth ara katmanı); Kişi 4 (family_groups modeli)

gateway/src/modules/family altında aile akışının yazma tarafını kurarsın; tek akış vardır. Kullanıcı grup kurar ve kendisi protected olur, e-postayla davet eder, davet family_groups.invites[] içinde {email, token, role, expiresAt, acceptedAt} olarak durur ve token tek kullanımlıktır; davetli mevcut hesabıyla (yoksa kayıt olup) kabul eder ve members[] dizisine guardian olarak eklenir. guardian ve protected uygulama rolü değil, grup içi üyelik rolüdür; JWT'deki role alanı (user | admin) ile karıştırılmaz. Davet e-postasını modül kendisi göndermez, FAMILY_INVITE olayını bildirim servisine iletir. Aynı modüldeki GET /family-alerts okuma ucu K3-09'da yazılır.

**Yapılacaklar**

- [ ] Modül iskeletini kur: router, controller, service ve doğrulama şemaları; Kişi 2'nin auth ara katmanını ve ortak hata gövdesini {code, message, details, requestId} kullan
- [ ] POST /family-groups (gövde {name}; ownerId oturumdaki kullanıcı): kurucuyu members[] içine role = protected ve joinedAt ile ekle; kullanıcının kurduğu grup zaten varsa 409
- [ ] GET /family-groups/mine: kullanıcının üye olduğu grupları, üyelerin adını ve rolünü döndür; bekleyen davetleri (acceptedAt boş, expiresAt geçmemiş) yalnızca kurucu görür ve token yanıtta yer almaz
- [ ] POST /family-groups/:id/invites {email}: yalnızca kurucu çağırabilir (üye ama kurucu değilse 403, üye değilse 404); crypto.randomBytes(32) ile token üret ve invites[] içine {email, token, role: guardian, expiresAt: 7 gün sonrası, acceptedAt: null} olarak $push et; aynı e-postaya açık davet ya da mevcut üyelik varsa 409
- [ ] Davet sonrası POST /internal/notifications ile (isteğin X-Request-Id başlığını taşıyarak) FAMILY_INVITE {groupId, email, token} olayını tetikle; e-postadaki bağlantı ön yüzün /family/invites/:token rotasına gider; bildirim servisi yanıt vermezse daveti $pull ile geri al ve 502 dön, yarım davet kalmasın
- [ ] POST /family-invites/:token/accept: JWT zorunlu; bulunamayan ya da expiresAt'i geçmiş token 404, acceptedAt'i dolu token 409, davet e-postası oturumdaki kullanıcıyla eşleşmezse 403
- [ ] Kabulü tek atomik updateOne ile yap (süzgeç: invites içinde token eşleşir, acceptedAt boş, expiresAt ileride; işlem: members[] içine {userId, role: guardian, joinedAt} $push ve invites.$.acceptedAt $set); aynı token'ın iki kez kabulü yarışta bile tek üye üretir
- [ ] DELETE /family-groups/:id/members/:userId: kurucu herkesi, guardian yalnızca kendini çıkarır ($pull); kurucu kendini çıkaramaz (409); başkasını çıkarmaya çalışan guardian 403, grup üyesi olmayan 404 (decisions §13.7)
- [ ] supertest ile modül testlerini yaz (en az 12): mutlu yol ve yukarıdaki her hata kodu; örnek yanıtları Kişi 5'e ilet

**Teslim ölçütü:** curl ve supertest ile: grup kurma → davet (Mailpit'te token'lı bağlantı içeren davet e-postası) → ikinci kullanıcıyla kabul → GET /family-groups/mine iki üyeyi protected ve guardian rolleriyle gösteriyor, mongosh'ta invites[] öğesinin acceptedAt alanı dolu; aynı token ikinci kez 409, başka e-postaya ait token 403, kurucu olmayanın daveti 403 dönüyor; üye çıkarıldıktan sonra mongosh'ta members[] içinde yok; en az 12 modül testi geçiyor.

## [K3-08] Gateway SOAP istemci modülü ve 60 sn'lik durum eşitleme işi

- **Aşama:** Aşama 3 – Entegrasyon
- **Sorumlu:** Kişi 3
- **İster:** SOAP ile iletişim; Mimariye uygun API
- **Bağımlılık:** K3-05, K3-06; Kişi 2 (complaints modülü, hata eşleme tablosu); Kişi 4 (complaints modeli, statusHistory)

Gateway'in kurum servisiyle konuşmasını sağlayan SOAP istemci modülünü gateway/src/clients/complaintSoapClient.js dosyasında yazıp PR ile gateway'e eklersin; Kişi 2'nin complaints modülü POST /complaints içinde bu modülü çağırır. Modül createComplaint ve getComplaintStatus fonksiyonlarını açar, gerçek HTTP üzerinden WSDL'den üretilen istemciyle çalışır; sahte ya da kısa devre yol içermez. Her çağrının ham zarfını rawSoapEnvelope {request, response} olarak döndürür. complaint-soap kapalıysa REST yanıtı 502 COMPLAINT_SERVICE_UNAVAILABLE olur ve kayıt failed kalır; failed kayıt aynı clientReferenceNo ile yeniden denenebilir, diğer durumlarda 409 döner. Ayrıca 60 saniyede bir çalışan durum eşitleme işini yazarsın: açık ihbarlar için GetComplaintStatus çağrılır, status değişmişse complaints.status güncellenir, complaints.statusHistory[] içine satır eklenir ve COMPLAINT_STATUS_CHANGED bildirimi tetiklenir. Tuzak: istemciyi gateway açılırken değil ilk kullanımda oluştur; yoksa complaint-soap geç açıldığında gateway toparlanamaz.

**Yapılacaklar**

- [ ] İstemci modülünü gateway/src/clients/complaintSoapClient.js dosyasında yaz: soap.createClientAsync ile contracts/wsdl/complaint.wsdl'den istemci, createComplaint(data) ve getComplaintStatus(complaintNo)
- [ ] İstemciyi tembel ve tekil oluştur; hata olursa önbelleğe alma. Uç adresini ortam değişkeninden (compose'ta http://complaint-soap:8001/complaint) setEndpoint ile ayarla
- [ ] Her çağrıya 5 sn zaman aşımı ver ve requestId'yi X-Request-Id HTTP başlığı olarak taşı ki iki tarafın logu eşleşsin
- [ ] Tipli hataları yaz: ComplaintFault.code okunur ve faultCode alanı (INVALID_REQUEST | COMPLAINT_NOT_FOUND | INTERNAL_ERROR) taşıyan ComplaintFaultError olur; bağlantı kurulamazsa ComplaintServiceUnavailableError, 5 sn dolarsa ComplaintTimeoutError fırlatılır; Fault'un hata nesnesindeki yeri için K3-03'te README'ye yazdığın biçimi kullan
- [ ] Her çağrının ham istek ve yanıt zarfını sonuçla (ve hatayla) birlikte rawSoapEnvelope {request, response} olarak döndür; Kişi 2 bunu complaints kaydında saklar ve GET /complaints/:id yanıtında verir, ön yüzdeki Teknik ayrıntı paneli gösterir
- [ ] Kişi 2 ile bağla ve birlikte sına: complaints modülü clientReferenceNo üretir ve createComplaint çağırır; başarıda pending → received; complaint-soap kapalıysa 502 COMPLAINT_SERVICE_UNAVAILABLE ve kayıt failed; failed kayıt için POST /complaints yinelenince aynı clientReferenceNo ile yeniden denenir, diğer durumlarda 409; ComplaintFault 502 + failed, zaman aşımı 504 + failed olur (Kişi 2'nin hata eşleme tablosu)
- [ ] Durum eşitleme işini yaz: 60 sn'de bir status değeri received ya da in_review olan complaints kayıtları için getComplaintStatus; kurum durumunu küçük harfli karşılığına çevir, değişimde status güncelle ve statusHistory[] içine $push; önceki tur bitmeden yenisi başlamasın; kuruma ulaşılamayan turda kayıt failed yapılmaz, yalnızca loglanır
- [ ] Değişimde POST /internal/notifications ile COMPLAINT_STATUS_CHANGED {complaintId, complaintNo, status} tetikle (userId ihbar sahibidir, alıcı kendisi olur); eşitleme turunun ürettiği requestId hem getComplaintStatus hem bu çağrıda X-Request-Id başlığı olarak taşınır; bildirim hatası eşitlemeyi durdurmaz, loglanır
- [ ] Testleri yaz: compose'taki gerçek complaint-soap'a karşı başarılı çağrı, Fault, servis kapalı, zaman aşımı, servis sonradan açılınca toparlanma ve elle ilerletme betiğiyle tetiklenen eşitleme turu

**Teslim ölçütü:** curl ile POST /api/v1/complaints gerçek SOAP çağrısıyla CMP-<yıl>-<8 karakter> biçimli complaintNo döndürüyor ve gateway ile complaint-soap loglarında aynı requestId görünüyor; GET /api/v1/complaints/:id yanıtında rawSoapEnvelope {request, response} dolu; kurum tarafında status ilerledikten (zamanlayıcı ya da elle ilerletme betiği) sonra en geç bir eşitleme turunda complaints.status güncelleniyor, statusHistory[] içine satır ekleniyor ve ihbar sahibine COMPLAINT_STATUS_CHANGED bildirimi düşüyor; complaint-soap kapalıyken çağrı 502 COMPLAINT_SERVICE_UNAVAILABLE dönüyor ve kayıt failed, servis açılınca gateway yeniden başlatılmadan aynı ihbar yinelenip received oluyor; modül testleri geçiyor.

## [K3-09] notifications modülü, GET /family-alerts ve uçtan uca testler

- **Aşama:** Aşama 3 – Entegrasyon
- **Sorumlu:** Kişi 3
- **İster:** Node.js/Vue.js ile yazılmış API; Mimariye uygun API
- **Bağımlılık:** K3-06, K3-07, K3-08; Kişi 1 (gerçek model gRPC servisinde); Kişi 2 (messages ve complaints modülleri, analiz akışı); Kişi 4 (seed ve sıfırlama betiği)

Önce zincirin son eksik parçasını yaz: gateway/src/modules/notifications altındaki beş uç ve guardian'ın uyarı akışı olan GET /family-alerts (family modülündedir: gateway/src/modules/family). Guardian varsayılan olarak yalnızca risk özetini görür; mesaj metni ancak korunan kişinin users.preferences.shareMessageText = true tercihiyle ve yalnızca bu ucun yanıtında eklenir. Okundu işaretinde gateway notifications koleksiyonuna yazmaz, isteği bildirim servisinin dahili uçlarına iletir. Ardından aşamanın sonunda, tüm sistemi compose ile gerçek servislerle açıp yalnızca gateway'in REST uçları üzerinden sınayan uçtan uca testleri tests/e2e/ altında yazarsın. Zamana bağlı adımlarda sabit bekleme yerine süre sınırlı yoklama kullan; durum eşitleme 60 sn'de bir çalıştığı için ihbar senaryosu kurum durumunu elle ilerletme betiğiyle ilerletir ve en çok 90 sn yoklar.

**Yapılacaklar**

- [ ] GET /notifications (page, limit): oturumdaki kullanıcının in_app kayıtlarını yeniden eskiye {items, page, limit, total} zarfıyla döndür; her öğede readAt bulunur, ön yüz okunmamışları buradan sayar; ön yüz 30 sn'de bir yoklayacağı için sorgunun {userId, createdAt} indeksini kullandığını explain çıktısında gör
- [ ] PATCH /notifications/:id/read ve POST /notifications/read-all: gateway isteği oturumdaki {userId} ve X-Request-Id başlığıyla bildirim servisinin PATCH /internal/notifications/:id/read ve POST /internal/notifications/read-all uçlarına iletir, readAt'i servis yazar; başkasının kaydı 404
- [ ] GET ve PUT /users/me/notification-preferences: gövde {email, inApp, shareMessageText}; users.preferences.notifications.email, users.preferences.notifications.inApp ve users.preferences.shareMessageText alanlarını oku/yaz; üçü de boolean, bilinmeyen alanı 400 ile reddet
- [ ] GET /family-alerts (family modülünde): guardian'a korunan üyelerin yüksek riskli mesajlarını (kim, riskScore, riskLevel, label, zaman) messages koleksiyonundan (analysis.riskLevel = high, guardian'ın joinedAt değerinden sonrakiler; decisions §13.7) {items, page, limit, total} zarfıyla döndür; mesaj metnini yalnızca korunan kişinin shareMessageText değeri true ise ekle; guardian olmayan boş liste alır
- [ ] İki modülün supertest testlerini yaz (en az 10) ve örnek yanıtları Kişi 5'e ilet
- [ ] Uçtan uca test ortamını tests/e2e/ altında kur: compose'u açıp gateway GET /health hazır dönene dek bekleyen betik, her koşuda benzersiz e-postalı kullanıcılar, davet token'ını Mailpit HTTP arayüzünden okuyan yardımcı (uç yolu Mailpit sürümüne bağlı dış bilgi, doğrulanacak)
- [ ] Senaryo 1-3: normal mesaj → riskLevel low, familyNotified false ve bildirim yok; grup kur → davet → kabul → kara listedeki alan adını içeren mesaj → riskLevel high, familyNotified true, steps içinde notify adımı, guardian'da in_app kayıt ve Mailpit'te e-posta; shareMessageText kapalıyken family-alerts metinsiz, açılınca metinli, grup dışı kullanıcı göremiyor
- [ ] Senaryo 4-6: POST /complaints → complaintNo, aynı messageId ikinci kez 409, elle ilerletme betiğinden sonra status ilerliyor ve COMPLAINT_STATUS_CHANGED bildirimi sahibine düşüyor; e-posta kanalı kapalı guardian'a e-posta gitmiyor ama in_app gidiyor; complaint-soap durdurulunca ihbar 502 COMPLAINT_SERVICE_UNAVAILABLE ve kayıt failed, analiz etkilenmiyor, servis açılınca aynı ihbar yinelenip received oluyor; ml-service durdurulunca 503 ML_UNAVAILABLE
- [ ] Tüm senaryoları tek komutla çalıştır ve ORT-04 entegrasyon gününde koş; bulunan hataları ilgili kişiye iş kaydı olarak aç ve düzeltme sonrası yeniden koş

**Teslim ölçütü:** curl ile: GET /notifications {items, page, limit, total} zarfıyla dönüyor, PATCH ve read-all sonrası readAt dolu; PUT /users/me/notification-preferences ile kapatılan e-posta kanalı sonraki olayda etkili; GET /family-alerts shareMessageText kapalıyken metinsiz, açıkken metinli; en az 10 modül testi geçiyor; tests/e2e/ altındaki takım tek komutla 6 senaryoyu arka arkaya iki koşuda hatasız geçiyor ve açılan iş kayıtlarının listesi docs altında.

## [K3-10] SoapUI test projesi ve SOAP kanıt paketi: istek, yanıt, Fault, zarf

- **Aşama:** Aşama 4 – Ders isterlerini tamamlama
- **Sorumlu:** Kişi 3
- **İster:** SOAP ile iletişim; NoSQL 9: Yetkilendirme
- **Bağımlılık:** K3-08, K3-09; ORT-04 (entegrasyon gününde açılan hatalar); Kişi 2 (complaints yanıtı, /health); Kişi 5 (Teknik ayrıntı paneli); Kişi 4 (DB kullanıcıları)

Demo ve rapor için SOAP'ın gerçekten kullanıldığını gösteren kanıtları üretirsin: SOAP gerçek HTTP ve WSDL üzerinden çalışır, sahte kip yoktur. SoapUI projesi WSDL'den üretilir, başarılı ve hatalı durumları doğrulamalarla içerir ve depoda paylaşılır. Kanıt paketi docs/evidence/soap/ altında toplanır: SoapUI istek/yanıt/Fault görüntüleri, curl ile alınmış ham zarf ve iki tarafın eşleşen logları. Aynı ham zarf GET /complaints/:id yanıtındaki rawSoapEnvelope {request, response} alanıyla ön yüzdeki Teknik ayrıntı panelinde complaintNo ile birlikte görünmelidir. Bu kartta ayrıca ORT-04 entegrasyon gününde çıkan kendi hatalarını kapatır ve servislerini kendi DB kullanıcılarına geçirirsin.

**Yapılacaklar**

- [ ] SoapUI projesini WSDL'den services/complaint-soap/soapui/ altında oluştur: geçerli CreateComplaint, eksik alan, tekrarlanan clientReferenceNo, geçerli GetComplaintStatus ve bilinmeyen complaintNo test durumları
- [ ] Doğrulamaları ekle: şema uyumu, complaintNo'nun CMP-<yıl>-<8 karakter> biçimi, Fault olmaması ya da beklenen ComplaintFault.code, yanıt süresi sınırı; projede gizli değer bulunmasın
- [ ] Kanıt görüntülerini al: SoapUI'da istek, yanıt ve Fault; curl -v ile HTTP başlıkları, SOAPAction ve ham zarf; hepsini docs/evidence/soap/ altına koy
- [ ] Gerçek bir ihbar için gateway ve complaint-soap loglarını aynı requestId ile yan yana docs/evidence/soap/ altına ekle; elle ilerletme betiğinden sonraki durum değişimini (GetComplaintStatus yanıtı ve statusHistory[]) da kanıta kat
- [ ] Teknik ayrıntı panelini Kişi 2 ve Kişi 5 ile birlikte dene: GET /complaints/:id yanıtındaki complaintNo ve rawSoapEnvelope {request, response} ekranda görünüyor, zarf düz metin olarak basılıyor
- [ ] Demo kipini denetle: kodda SOAP için sahte ya da kısa devre yol kalmadığını tara; kökteki GET /health çıktısının services{} alanındaki complaintSoap ve notification anahtarlarının dolması için iki servisin /health uçlarını Kişi 2'ye bildir
- [ ] complaint-soap'ı complaint_soap_rw, notification'ı notification_rw kullanıcısına geçir; complaint-soap'ın institution_complaints dışına, gateway_rw'nin de notifications'a yazamadığını mongosh çıktısıyla göster (Kişi 4 ile; çıktı docs/evidence/mongo/ altına)
- [ ] ORT-04 entegrasyon gününde sana açılan hataları kapat, tests/e2e/ testlerini yeniden koş; iki servisin README'sini çalıştırma, STATUS_STEP_SECONDS, elle ilerletme betiği ve örnek çağrılarla güncelle

**Teslim ölçütü:** SoapUI projesindeki en az 5 test durumu çalışan sisteme karşı hatasız geçiyor; docs/evidence/soap/ altında istek, yanıt ve Fault görüntüleri, HTTP başlıklarıyla ham zarf ve eşleşen iki log var; ön yüzdeki Teknik ayrıntı panelinde gerçek bir ihbarın complaintNo'su ve rawSoapEnvelope içeriği görünüyor; servisler kendi DB kullanıcılarıyla çalışıyor ve yetki dışı yazma mongosh'ta reddediliyor; uçtan uca testler yeniden geçiyor.

## [K3-11] SOA raporu: REST / SOAP / gRPC protokol karşılaştırma bölümü

- **Aşama:** Aşama 4 – Ders isterlerini tamamlama
- **Sorumlu:** Kişi 3
- **İster:** SOAP ile iletişim; gRPC ile iletişim
- **Bağımlılık:** K3-10; Kişi 1 (gRPC örnek çağrısı ve ölçümü); Kişi 2 (SOA raporu derlemesi, REST örnekleri)

SOA raporunu Kişi 2 derler; üç protokolü karşılaştıran bölümü docs/protocol-comparison.md dosyasında sen yazarsın. Genel bilgiyi tekrarlamakla yetinme, bu projedeki gerçek kullanımdan ölçüm koy: aynı verinin JSON, SOAP zarfı ve Protobuf olarak bayt boyutu ile her protokolde 100'er ardışık çağrının ortalama ve p95 süresi. Ölçümde dürüst ol: uçlar farklı iş yaptığı için süreler birebir kıyaslanamaz, bunu sınırlama olarak yaz. Bölüm 'hangi protokolü nerede, neden kullandık' sorusuna hocanın katman adlarıyla net yanıt vererek bitmeli: ClassifierService (gRPC) ve ComplaintService (SOAP) 'İş hizmeti', dahili REST ile çağrılan notification gönderimi ve link-check 'Altyapı hizmetleri' katmanındadır; ön yüz gateway'deki iş proseslerine REST ile ulaşır.

**Yapılacaklar**

- [ ] Karşılaştırma tablosunu doldur (en az 8 ölçüt): veri biçimi, sözleşme (OpenAPI, WSDL, .proto), taşıma, hata modeli, akış desteği, tarayıcıdan kullanım, araç desteği, ileti boyutu; her satırda projeden dosya ya da uç örneği
- [ ] Aynı ihbar verisini JSON, SOAP zarfı ve Protobuf olarak (Protobuf için yalnızca ölçüm amaçlı geçici bir .proto ile) seri hale getirip bayt boyutlarını ölç; ham örnekleri eke koy
- [ ] Gecikmeyi ölç: POST /api/v1/messages/analyze (REST), ClassifyMessage (gRPC) ve GetComplaintStatus (SOAP) için basit betikle 100'er ardışık çağrı; makineyi, kipleri (MODEL_BACKEND=real) ve koşulları yaz
- [ ] Hata modelini aynı senaryoyla göster: geçersiz istek REST'te 400 ve {code, message, details, requestId}, SOAP'ta INVALID_REQUEST kodlu ComplaintFault zarfı, gRPC'de INVALID_ARGUMENT durumu; yanına ulaşılamayan servis örneklerini koy (502 COMPLAINT_SERVICE_UNAVAILABLE, 503 ML_UNAVAILABLE)
- [ ] Sözleşme ve araç deneyimini yaz: WSDL'den çalışma anında istemci üretme, .proto'dan yükleme ya da kod üretme, OpenAPI'den belge; SoapUI, grpcurl ve curl ile deneme kolaylığı
- [ ] Seçim gerekçelerini Kişi 1 ve Kişi 2 ile gözden geçirip yaz: ML için gRPC, kurum ihbarı için SOAP, ön yüz için REST; her birinin 6 katmandaki yerini hocanın katman adlarıyla belirt
- [ ] Sınırlamaları açıkça belirt: kurum servisi simülasyondur, ölçümler tek makinede ve küçük örneklemle alınmıştır
- [ ] Bölümü derleme için Kişi 2'ye teslim et; ORT-06 sunumu için tek slayta sığan özet tabloyu hazırla

**Teslim ölçütü:** docs/protocol-comparison.md içinde: en az 8 ölçütlü ve her satırı projeden örnekli karşılaştırma tablosu, üç biçimin bayt boyutları, 100'er çağrının ortalama ve p95 süreleri (koşullarıyla), üç protokolde aynı hatanın örnekleri, katman adlarıyla seçim gerekçeleri ve sınırlamalar tamam; Kişi 1 ve Kişi 2 teknik doğruluğu PR'da onayladı; tek slaytlık özet tablo hazır.

## [K3-12] Kapanış: demo kipleriyle son koşu, rapor ve demo girdileri

- **Aşama:** Aşama 5 – Test, rapor, sunum
- **Sorumlu:** Kişi 3
- **İster:** Destek
- **Bağımlılık:** K3-09, K3-10, K3-11; ORT-05 (kod dondurma); ORT-06 (rapor gözden geçirme ve sunum); ORT-07 (demo senaryosu ve provası); ORT-08 (kanıt tablosu); Kişi 2 (SOA raporu derlemesi); Kişi 4 (NoSQL raporu)

Son aşamada yeni özellik yazılmaz; kendi parçalarının demo kipleriyle çalıştığını kanıtlar ve ortak belgelere girdi verirsin. SOA raporunu Kişi 2, NoSQL raporunu Kişi 4 derler; rapor gözden geçirme ve sunum ORT-06'da, demo senaryosu, provası ve yedek video ORT-07'de, teslim paketi ve kanıt tablosu ORT-08'dedir; sen yalnızca kendi bölümlerini ve satırlarını teslim edersin. Demo gerçek teknolojiyle yapılır: SOAP gerçek HTTP ve WSDL üzerinden çalışır, sorun çıkarsa sahte kipe geçilmez, servis yeniden başlatılır. Yedek demo videosu da gerçek servislerle kaydedilir.

**Yapılacaklar**

- [ ] ORT-05 kod dondurma gününde birim, modül, SoapUI ve uçtan uca testlerin tümünü demo kiplerinde (MODEL_BACKEND=real, SAFE_BROWSING_MODE=live, VITE_USE_MOCKS=false) son kez koş; çıktıyı docs altına koy
- [ ] SOA raporu için kendi bölümlerini yazıp Kişi 2'ye ver: complaint-soap tasarımı ve WSDL açıklaması (ComplaintService, İş hizmeti katmanı), notification servisi (olaylar, şablon, yeniden deneme; Altyapı hizmetleri katmanı), family akışı
- [ ] NoSQL raporu için Kişi 4'e girdi ver: family_groups.members[] ve invites[] üzerinde $push, $pull ve atomik kabul (acceptedAt) örnekleri, complaints.statusHistory[] güncellemesi, notifications üzerindeki attempts ve nextAttemptAt sorgusu
- [ ] ORT-08 kanıt tablosundaki kendi satırlarını dosya yollarıyla doldur: docs/evidence/soap/ altındaki SoapUI görüntüleri, ham zarf ve eşleşen loglar, Mailpit e-postası, family ve notifications test çıktıları
- [ ] ORT-07 demo senaryosuna kendi adımlarını süre ve ön koşullarıyla ver: davet → kabul → yüksek riskli mesaj → guardian uyarısı → ihbar → durum değişimi; durum değişimi sahnede elle ilerletme betiğiyle tetiklenir, STATUS_STEP_SECONDS varsayılan 60'ta kalır ve eşitleme turu için en çok 60 sn bekleme senaryoya yazılır
- [ ] Demo öncesi kontrol listeni yaz ve ORT-07 provasında uygula: ?wsdl adresi açılıyor, Mailpit temiz, veritabanı tam seed ile kurulu (--reference-only değil), demo hesapları hazır ve aralarında henüz aile grubu yok (demo davet → kabul ile başlar), GET /health çıktısında modes canlı (modelBackend real, safeBrowsingMode live) ve services{} içinde complaintSoap ile notification ayakta; düşen servis için yeniden başlatma komutu hazır
- [ ] ORT-06 sunumundaki kendi kısmını (SOAP, bildirim, protokol özet tablosu) prova et; olası hoca sorularına kısa yanıt notları hazırla (neden SOAP, simülasyonun sınırı, clientReferenceNo)
- [ ] Kod temizliği yap: ölü kod ve sabit yanıt kalıntıları, .env.example girdileri, README'ler, depoda gizli değer taraması

**Teslim ölçütü:** Demo kipleriyle bütün testler geçti ve çıktısı docs altında; rapor girdileri Kişi 2 ve Kişi 4'e PR ile teslim edilip birleştirildi; ORT-08 kanıt tablosundaki Kişi 3 satırlarının hepsi dosya yoluyla dolu; ORT-07 demo provasında kendi adımları kesintisiz ve sahte kipsiz çalıştı; depoda gizli değer ve sabit yanıt kalıntısı yok.

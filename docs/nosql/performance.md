# Sorgu performansı ve indeksler (NoSQL 8), K4-10

- **İndeks tanımları:** `db/init/02-indexes.js` (11 performans indeksi). Doğruluk için gereken benzersiz, TTL ve servislerin kendi kurduğu indeksler `db/init/01-collections.js`'tedir (K4-03, K4-04).
- **Ölçüm betiği:** `db/evidence/performance.mongosh.js`; hepsini çalıştıran `bash db/evidence/10-performance.sh [çıktı-klasörü]`. Önce `02-indexes.js`'i uygular, bu yüzden var olan bir volume'a indeksleri getirmenin yolu da budur.
- **Kanıt:** `docs/evidence/mongo/10-performance/` (`NOW=2026-12-15T21:38:15Z`, MongoDB 7.0.50, boş bir konteynere aynı gün yüklenen tam K4-05 seed'i: 50.000 mesaj, 50.000 analiz sonucu, 7.378 bildirim, 1.500 şikâyet, 1.443 kurum kaydı, 1.000 geri bildirim).
  - `01-apply.txt`: 02-indexes.js çıktısı · `02-getIndexes.txt`: `db.messages.getIndexes()` ve diğerleri · `03-measure.txt`: tüm ölçümler · `explain-raw.json`: S1-S12'nin önce/sonra ham `explain('executionStats')` çıktıları · `04-safety.txt`: ölçümün `fraudshield`'i değiştirmediğinin sınaması, hata senaryosu dahil (`bash db/evidence/performance-safety.sh`).

## 1. Yöntem

| Kural | Nasıl |
|---|---|
| Önce / sonra | "Önce" bu PR'dan önceki `main`'dir: `02-indexes.js`'teki indeksler `collMod {index: {name, hidden: true}}` (hideIndex) ile gizlenir, "sonra" `hidden: false` (unhideIndex). İndeks silinip yeniden kurulmaz; gizli indeksin bakımı sürer, yalnız planlayıcı onu görmez. `collMod` plan önbelleğini de temizler. |
| Tekrar | Her sorgu her durumda bir kez ısınma için, sonra 3 kez çalışır. Süre 3 ölçümün **ortancasıdır** (duvar saati, mongosh ile mongod aynı makinede). Tek tek ölçümler `03-measure.txt`'te parantez içindedir. |
| Sayılar | Plan, `totalKeysExamined`, `totalDocsExamined`, `nReturned` aynı sorgunun `explain('executionStats')` çıktısından. Aggregation'larda bu sayılar `$cursor` aşamasınındır: `nReturned` pipeline'a giren belge sayısıdır (yanıt `$facet` yüzünden tek belgedir). |
| Kullanıcı | S1, S2 ve S12 en çok mesajı olan kullanıcıyla (472 mesaj), S3 en çok uygulama içi bildirimi olan kullanıcıyla (116) çalışır. Betik kullanıcıyı her çalıştırmada aynı kuralla seçer. |
| Yalıtım | `fraudshield` yalnız okunur. Gereken koleksiyonlar geçici `fs_k4_10_measure` veritabanına kopyalanır; indeks gizleme, geçici indeksler (`tmp_*`) ve profiler yalnız orada çalışır. Var olan `system.profile` kayıtları ve profiler düzeyi bu yüzden etkilenmez. Kopya ve sunucu genelindeki `slowms` / `sampleRate` ayarı hata olsa da `finally` içinde silinir / geri yüklenir. Tek istisna S10'dur: kopyalamak time-series kovalarını yeniden paketleyeceği için asıl `risk_events` okunur. |
| Hata senaryosu | `performance-safety.sh` ayrı bir konteynerde, önceden profiler kaydı ve özel ayar varken ölçümü bir kez ortasında hata verdirerek, bir kez hatasız çalıştırır. Belge özetleri (`dbHash`), indeksler, profiler kayıtları ve ayarları, veritabanı listesi iki koşuda da önce = sonra (`04-safety.txt`). |

## 2. Sorgu envanteri (API'nin çalıştırdığı sorgular)

Kod taranarak çıkarıldı; Kişi 2 (gateway) ve Kişi 3 (notification, complaint) onayı PR'da isteniyor. 11-13 Kişi 3'ün, 14-15 Kişi 2'nin incelemesiyle eklendi.

| # | Uç / servis | Koleksiyon | Süzgeç | Sıralama | Kullanılan indeks |
|---|---|---|---|---|---|
| 1 | `POST /messages/analyze` son adım (gateway) | analysis_results | `{messageId, userId}` | - | `messageId_1` (**yeni**, S4) |
| 2 | `GET /family-alerts` (#154) | messages | `$or` [ `{userId, 'analysis.riskLevel': 'high', createdAt: {$gt}}` ] | `createdAt: -1` | `userId_riskLevel_createdAt` (**yeni**, S2) |
| 3 | `GET /notifications` (#154) | notifications | `{userId, channel: 'in_app'}` | `createdAt: -1` | `userId_channel_createdAt` (**yeni**, S3) |
| 4 | `GET /admin/feedback` (K4-09, #150) | user_feedback | `{status}` | `createdAt: 1, _id: 1` | `status_createdAt_id` (**yeni**, S6) |
| 5 | `GET /stats/malicious-domains` | messages | `{createdAt aralığı, 'links.verdict': 'malicious'}` | - | `links.verdict_createdAt` (**yeni**, S7) |
| 6 | `GET /stats/top-reported-numbers` | complaints | `{createdAt aralığı, reportedNumber: {$type: 'string'}}` | - | `createdAt_reportedNumber` (**yeni**, S8) |
| 7 | `GET /stats/summary`, `weekly-by-category` | daily_stats, risk_events | `_id` aralığı · `ts` aralığı | - | `_id_` · time-series kümelenmiş indeksi (S9, S10) |
| 8 | link-check kara liste | blacklisted_domains | `{domain, isActive: true, $or: [...source]}` | - | `domain_1_source_1` |
| 9 | Aktif model (gateway classifierCatalog) | model_versions | `{isActive: true}` | - | `isActive_1_single_active` (**yeni**) |
| 10 | Şikâyet durum eşitleme (#120), aile grubu, oturum, giriş | complaints, family_groups, sessions, users | `{status: {$in}}` · `members.userId` · `refreshTokenHash` · `email` | `lastSyncedAt, _id` · `createdAt, _id` | 01-collections.js'teki indeksler |
| 11 | Kurum durumunu ilerletme `advanceDue` (complaint-soap, 60 sn'de bir iki `updateMany`) | institution_complaints | `{status: 'IN_REVIEW' \| 'RECEIVED', updatedAt: {$lte: kesim}}` | - | `status_updatedAt` (**yeni**, S11) |
| 12 | Yeniden deneme turu `claimDueEmail` (notification) | notifications | `{status: 'queued', nextAttemptAt: {$lte: şimdi}}` | `nextAttemptAt: 1` | `nextAttemptAt_1_queued` (01-collections.js, partial; §7) |
| 13 | Tümünü okundu yap `markAllRead` (notification, `updateMany`) | notifications | `{userId, channel: 'in_app', readAt: null}` | - | `userId_channel_createdAt` öneki (`userId, channel`); `readAt` belge üzerinde süzülür |
| 14 | `GET /messages` (gateway `messages/history.js`) | messages | `{userId}` + isteğe bağlı `analysis.label`, `analysis.riskLevel`, `createdAt` aralığı, `q` için `text` veya `sender` üzerinde büyük/küçük harf duyarsız regex (`$or`) | `createdAt: -1, _id: -1` | `userId_createdAt_id` (**yeni**, S12); etiket ya da risk süzgeci varsa o alanı içeren bileşik indeks |
| 15 | `GET /complaints` (gateway `data/mongoStore.js`) | complaints | `{userId}` | `createdAt: -1, _id: -1` | `userId_1_messageId_1` öneki (`userId`); sıralama bellekte, bilerek (aşağıda) |

13 için ayrı indeks eklenmedi: önek, taramayı tek kullanıcının bildirimleriyle sınırlar (en çok bildirimi olan kullanıcıda 116 anahtar, 116 belge, 34 eşleşme; `03-measure.txt` §4).

14 ve 15'in ilk sayfası (`limit 20`), öteki bütün indeksler açıkken (`03-measure.txt` §1c):

| Sorgu | `{userId, createdAt: -1, _id: -1}` yokken: keys / docs | varken |
|---|---:|---:|
| messages, süzgeçsiz (472 mesaj) | 472 / 472, `SORT` | 20 / 20, `SORT` yok |
| messages, `createdAt` son 90 gün | 239 / 235, `SORT` | 20 / 20, `SORT` yok |
| messages, `text: /kargo/i` | 472 / 472, `SORT` | 125 / 125, `SORT` yok |
| messages, `analysis.label` ya da `analysis.riskLevel` | 69 / 69, `SORT` | 69 / 69, `SORT` (plan değişmez) |
| complaints (25 ihbar) | 25 / 25, `SORT` | 20 / 20, `SORT` yok |

Bu satır, yalnızca `text` alanına uygulanan deneysel regex ölçümüdür; #176 sonrasında gerçek `q` sorgusu `text` **veya** `sender` alanını tarar. Tablodaki sayı bu iki alanlı sorgunun ölçümü değildir; iki regex alanı için ayrı indeks sonucu iddia edilmez.

- **messages'a eklendi.** Mesaj geçmişi kullanım sürdükçe büyür; indeks yokken her sayfa isteği kullanıcının bütün mesajlarını okuyup sıralıyordu.
- **complaints'e bilerek eklenmedi.** Bir kullanıcının ihbar sayısı küçüktür: ihbar, kendi mesajı için elle açılır ve mesaj başına en çok birdir. En çok ihbarı olan kullanıcıda 25 belge yerine 20 belge okunur; bu kazanç her ihbar yazmasına bir anahtar daha eklemeye değmez. Kullanıcı başına ihbar yüzlere çıkarsa (250 ihbarlık yapay ölçümde 250 yerine 20 belge) aynı indeks eklenmelidir.
- Etiket ya da risk süzgecinde `SORT` kalır, çünkü o indekslerde `_id` yoktur. Sıralanan küme yalnız süzgece uyan belgelerdir (burada 69).

Ek olarak S1 (#46'daki ESR örneği) ve S5 (metin arama) ders isterini göstermek için ölçülmüştür; bugün bu biçimde çalışan bir uç yoktur.

## 3. Önce / sonra tablosu (12 sorgu)

| Sorgu | Durum | Plan | keys | docs | nReturned | docs / nReturned | süre (ms) |
|---|---|---|---:|---:|---:|---:|---:|
| **S1** ESR: `messages.find({userId, 'analysis.label': 'fraud', 'analysis.riskScore': {$gte: 70}}).sort({createdAt: -1})` | önce | `SORT ← COLLSCAN` | 0 | 50.000 | 69 | 724,6 | 27 |
| | sonra | `FETCH ← IXSCAN(userId_label_createdAt_riskScore_esr)` | 70 | 69 | 69 | 1,0 | 2 |
| **S2** family-alerts kolu: `{userId, riskLevel: 'high', createdAt > katılma}`, `limit 20` | önce | `PROJECTION_SIMPLE ← SORT ← COLLSCAN` | 0 | 50.000 | 20 | 2.500 | 24 |
| | sonra | `LIMIT ← PROJECTION_SIMPLE ← FETCH ← IXSCAN(userId_riskLevel_createdAt)` | 20 | 20 | 20 | 1,0 | 1 |
| **S3** bildirimler: `{userId, channel: 'in_app'}`, `limit 20` | önce | `SORT ← COLLSCAN` | 0 | 7.378 | 20 | 368,9 | 5 |
| | sonra | `LIMIT ← FETCH ← IXSCAN(userId_channel_createdAt)` | 20 | 20 | 20 | 1,0 | 1 |
| **S4** analiz kaydı güncellemesi: `{messageId, userId}` | önce | `COLLSCAN` | 0 | 50.000 | 1 | 50.000 | 23 |
| | sonra | `FETCH ← IXSCAN(messageId_1)` | 1 | 1 | 1 | 1,0 | 1 |
| **S5** metin: önce `{text: /kargo/i}`, sonra `{$text: {$search: 'kargo'}}` | önce | `PROJECTION_SIMPLE ← COLLSCAN` | 0 | 50.000 | 7.168 | 7,0 | 54 |
| | sonra | `PROJECTION_SIMPLE ← TEXT_MATCH ← FETCH ← IXSCAN(text_tr)` | 7.168 | 7.168 | 7.168 | 1,0 | 32 |
| **S6** geri bildirim kuyruğu: `{status: 'pending'}`, `limit 20` | önce | `SORT ← COLLSCAN` | 0 | 1.000 | 20 | 50,0 | 2 |
| | sonra | `LIMIT ← FETCH ← IXSCAN(status_createdAt_id)` | 20 | 20 | 20 | 1,0 | 2 |
| **S7** `GET /stats/malicious-domains` | önce | `PROJECTION_SIMPLE ← COLLSCAN` | 0 | 50.000 | 969 | 51,6 | 31 |
| | sonra | `PROJECTION_SIMPLE ← FETCH ← IXSCAN(links.verdict_createdAt)` | 969 | 969 | 969 | 1,0 | 13 |
| **S8** `GET /stats/top-reported-numbers` | önce | `PROJECTION_SIMPLE ← COLLSCAN` | 0 | 1.500 | 444 | 3,4 | 5 |
| | sonra | `PROJECTION_COVERED ← IXSCAN(createdAt_reportedNumber)` | 444 | **0** | 444 | 0 | 5 |
| **S9** `GET /stats/summary` | önce = sonra | `PROJECTION_DEFAULT ← FETCH ← IXSCAN(_id_)` | 52 | 52 | 52 | 1,0 | 3 → 3 |
| **S10** `GET /stats/weekly-by-category` | önce = sonra | `CLUSTERED_IXSCAN` | 0 | 684 | 318 | 2,2 | 9 → 8 |
| **S11** `advanceDue` boş turu: `{status: 'IN_REVIEW', updatedAt: {$lte: kesim}}` | önce | `COLLSCAN` | 0 | 1.443 | 0 | 1.443 / 0 | 3 |
| | sonra | `FETCH ← IXSCAN(status_updatedAt)` | 0 | **0** | 0 | 0 / 0 | 1 |
| **S12** `GET /messages`: `{userId}`, sıralama `{createdAt: -1, _id: -1}`, `limit 20` | önce | `SORT ← COLLSCAN` | 0 | 50.000 | 20 | 2.500 | 23 |
| | sonra | `LIMIT ← FETCH ← IXSCAN(userId_createdAt_id)` | 20 | 20 | 20 | 1,0 | 1 |

**Okuma:**

- S1-S4, S6 ve S12'de okunan belge sayısı döndürülen belge sayısına iner (oran 1,0); bellekte sıralama (`SORT`) kalkar, çünkü indeks sırası istenen sıradır. S2, S3 ve S12'de `limit 20` indeks üzerinden 20 anahtarda durur; önce 50.000 (S2, S12) ve 7.378 (S3) belgenin hepsi okunup sıralanıyordu.
- S4 en önemli bulgudur: her mesaj analizinin son adımı (`results.updateOne({messageId, userId})`) indeks yokken 50.000 belgelik tam tarama yapıyor. Koleksiyon büyüdükçe her analiz isteği yavaşlardı.
- S5'te iki sorgu aynı şey değildir: regex yalnız "kargo" dizesini bulur, text indeks Türkçe kök bulma uygular ve durak kelimelerini atlar. `$search: 'kargonuz'` 7.168 belge döndürür (kök "kargo"), `/kargonuz/i` 0 (`03-measure.txt` §1b). Text indeks olmadan `$text` hiç çalışmaz.
- S8'de `reportedNumber` de indekste olduğu için `$type` süzgeci ve `$group`'un okuduğu iki alan indeksten gelir: plan **kapsayan** (`PROJECTION_COVERED`) olur, hiç belge okunmaz. 1.500 belgede süre kazancı yoktur (ikisi de 5 ms); kazanç belge okumasının sıfıra inmesidir ve koleksiyon büyüdükçe görünür.
- S9 ve S10'a yeni indeks gerekmez: summary `daily_stats`'in `_id` (gün) aralığını, weekly-by-category time-series'in kümelenmiş indeksini kullanır. Süre farkları ölçüm gürültüsüdür.
- S11 kararlı hâli ölçer: vadesi gelen kayıtlar ilerletilmiştir, tur boş döner. Bu tur dakikada bir, iki durum için ayrı çalışır; indeks yokken her seferinde koleksiyonun tamamı iki kez okunur ve kurum kayıtları silinmediği için bu maliyet sürekli artar. Bugünkü 1.443 belgede süre farkı 2 ms'dir; indeksin gerekçesi süre değil, boş turun belge okumamasıdır.

## 4. İndeks türleri

| Tür | İndeks | Dosya | Kanıt |
|---|---|---|---|
| Benzersiz | `analysis_results {messageId: 1}`, `users {email: 1}`, `notifications {dedupeKey: 1}` ... | 02 · 01 | S4, `02-getIndexes.txt` |
| Bileşik (ESR) | `messages {userId: 1, 'analysis.label': 1, createdAt: -1, 'analysis.riskScore': 1}` | 02 | S1, §5 |
| Metin | `messages {text: 'text'}`, `default_language: 'turkish'` | 02 | S5 |
| TTL | `sessions {expiresAt: 1}`, `link_checks {expiresAt: 1}`, `blacklisted_domains {expiresAt: 1}` | 01 | `docs/evidence/mongo/03-collections/` |
| Partial | `notifications {nextAttemptAt: 1}` (`status: 'queued'`), `model_versions {isActive: 1}` | 01 · 02 | §7, §8 |
| Multikey | `messages {'links.verdict': 1, createdAt: -1}`, `family_groups {'members.userId': 1}`, `{'invites.token': 1}` | 02 · 01 | S7 |
| Kapsayan sorgu | `blacklisted_domains {domain: 1, isActive: 1}`, `complaints {createdAt: 1, reportedNumber: 1}` | 01 · 02 | §6, S8 |

Yedi türün yedisi de kullanılıyor (teslim ölçütü en az altı). Partial `notifications` ve multikey `family_groups` indeksleri #46'da 02-indexes.js için yazılmıştı; servisler (#117, #118) onlara dayandığı için K4-04'te 01-collections.js'e girdiler ve orada kaldılar (aynı indeksi iki yerde tanımlamak ad çakışması riskidir).

`text` dili: MongoDB'nin text indeksi `turkish` dilini destekler (kök bulma ve durak kelimeleri). Doğrulama: indeks `default_language: 'turkish'` ile kuruldu (`02-getIndexes.txt`) ve `$search: 'kargonuz'` kök "kargo" üzerinden 7.168 belgeyi buldu; aynı kelime regex'le 0 belge bulur (`03-measure.txt` §1b).

## 5. ESR kuralı: neden `createdAt` aralık alanından önce

Aynı S1 sorgusu iki indeksle `hint` verilerek çalıştırıldı (`03-measure.txt` §2):

| İndeks | Plan | keys | docs | Bellekte sıralama |
|---|---|---:|---:|---|
| `{userId, label, createdAt: -1, riskScore}` (ESR) | `FETCH ← IXSCAN` | 70 | 69 | yok |
| `{userId, label, riskScore, createdAt: -1}` (aralık sıralamadan önce) | `FETCH ← SORT ← IXSCAN` | 69 | 69 | **var** |

Aralık alanı (`riskScore`) önce gelince indeks createdAt sırasını korumaz ve sunucu sonucu bellekte sıralar. ESR sırasında indeks zaten createdAt'e göre sıralıdır; aralık süzgeci anahtar üzerinde uygulanır (bir fazla anahtar okunur: 70'e 69). Bu kullanıcıda 69 belge olduğu için süre farkı küçüktür; bellekte sıralama sayfalamada ve 100 MB sıralama sınırında sorun olur.

## 6. Kapsayan sorgu (covered query)

`blacklisted_domains.find({domain, isActive: true}, {_id: 0, domain: 1, isActive: 1})`, `{domain: 1, isActive: 1}` indeksiyle: plan `PROJECTION_COVERED ← IXSCAN`, **totalDocsExamined 0**. Aynı sorgu projeksiyonsuz: `FETCH ← IXSCAN`, totalDocsExamined 1. `_id` projeksiyondan çıkarılmazsa sorgu kapsanmaz (indekste `_id` yok).

## 7. Tam ve partial indeks boyutu

`notifications {nextAttemptAt: 1}` (7.378 belge, `status: 'queued'` olan 0):

| İndeks | Boyut |
|---|---:|
| Tam (`tmp_nextAttemptAt_full`, ölçüm için geçici) | 45.056 bayt |
| Partial (`nextAttemptAt_1_queued`, `status: 'queued'`) | 8.192 bayt |

Tam indeks `nextAttemptAt: null` olan gönderilmiş bildirimleri de tutar; partial yalnız yeniden denenecekleri tutar. Yeniden deneme sorgusu (`{status: 'queued', nextAttemptAt: {$lte: now}}`) partial indeksi kullanır: `FETCH ← IXSCAN(nextAttemptAt_1_queued)`. Partial indeks yalnız sorgu süzgeci `partialFilterExpression`'ı kapsıyorsa seçilir.

## 8. Benzersiz + partial: tek aktif model

`model_versions {isActive: 1}`, `unique: true`, `partialFilterExpression: {isActive: true}`. Deneme veritabanında (sonra silinir): iki pasif ve bir aktif sürüm eklenir; ikinci aktif sürüm **E11000** ile reddedilir; `findOne({isActive: true})` bu indeksi kullanır. Pasif sürüm sayısı sınırsızdır, çünkü onlar indekse girmez. Kişi 1 yeni modeli etkinleştirirken önce eskisini `isActive: false` yapmalıdır (ya da ikisini tek transaction'da).

## 9. Kova (bucket) kazancı

Aynı 8 haftalık özet iki yoldan (`03-measure.txt` §6):

| Kaynak | Okunan belge | Süre (ms, ortanca) |
|---|---:|---:|
| `daily_stats` (gün kovası, `summaryPipeline`) | 52 | 3 |
| Ham `analysis_results` (`crossCheckPipeline`, kanal için `$lookup messages`) | 50.000 (+ 29.132 lookup) | 839 |

Kova deseni ~960 kat daha az belge okur ve ~280 kat daha hızlıdır. Ham hesap yalnız K4-06'daki sağlama betiğinde çalışır; API her zaman `daily_stats`'i okur. Sağlama yolu için `analysis_results {createdAt}` indeksi eklenmedi: o bir kanıt betiğidir, her analiz yazmasına bir anahtar daha eklemeye değmez.

## 10. Profiler ve `$indexStats`

**Profiler** `db.setProfilingLevel(1, {slowms: 50})` ile ölçüm boyunca yalnız ölçüm kopyasında açık tutuldu. 50 ms'yi aşan işlemler (`03-measure.txt` §7; explain ve geçici indeks komutları hariç):

| Süre | İşlem | Plan | Ne |
|---:|---|---|---|
| 787-877 ms (4 kez) | aggregate `analysis_results` | COLLSCAN | §9'daki ham özet (yalnız sağlama betiği) |
| 63 ms (1 kez) | getMore `messages` | COLLSCAN | S5'in önceki hâli (regex, indeks gizli) |

İndeksli hâllerin hiçbiri 50 ms'yi aşmadı. Önce hâlindeki tam taramalardan yalnız S5 bir kez eşiği aştı; koleksiyon büyüdükçe S1, S2, S4, S7 ve S12 de aşar.

**`$indexStats`** iki yerde okundu (`03-measure.txt` sonu): ölçüm kopyasında (bu ölçümdeki kullanım) ve `fraudshield`'de (konteyner son başladığından beri). On bir performans indeksinin hepsi ölçümde kullanıldı. Aşağıdakiler ikisinde de sıfırdır; kanıt yeni açılmış, servis trafiği almamış bir konteynerden alındığı için bu, gereksiz oldukları anlamına gelmez:

| İndeks (ops = 0) | Neden kalıyor |
|---|---|
| `notifications.dedupeKey_1`, `link_checks.urlHash_1`, `devices.userId_1_deviceKey_1`, `user_feedback.userId_1_messageId_1`, `institution_complaints.complaintNo_1` ve `clientReferenceNo_1`, `family_groups.ownerId_1`, `model_versions.version_1`, `training_samples.textHash_1` | Benzersizlik kuralı; upsert'ler ve tekrar denetimi ona dayanır (silinirse tekrar kayıt açılır). |
| `sessions.expiresAt_1`, `link_checks.expiresAt_1`, `blacklisted_domains.expiresAt_1` | TTL; silme işi sunucunun arka plan görevidir, `$indexStats`'a sorgu olarak yansımaz. |
| `notifications.nextAttemptAt_1_queued`, `complaints.status_1_lastSyncedAt_1__id_1`, `family_groups.members.userId_1` ve `invites.token_1` | Servis sorguları (yeniden deneme turu, durum eşitleme, grubum, davet kabulü); ölçüm konteynerinde o istek gelmedi. |
| `blacklisted_domains.domain_1_isActive_1` | Kapsayan sorgu örneği (§6). |
| `training_samples.label_1_split_1` | Kişi 1'in sınıf × bölme sayımı için tasarımda var (`docs/mongo-design.md` §6, K1-09). |

Sonuç: **kaldırılan indeks yok**; kullanılmayan görünen her indeksin bir doğruluk ya da servis gerekçesi var. `$indexStats` sayaçları mongod yeniden başlayınca sıfırlanır; karar sunucu uzun süre gerçek trafikle çalıştıktan sonra tekrar bakılarak verilmelidir.

## 11. Yazma maliyeti

Her indeks her insert'te bir anahtar daha yazar; text indeks bir mesaj için kelime başına bir anahtar yazar. `messages`'a bu PR'la beş indeks eklendi (toplam altı, `_id` dahil). `institution_complaints`'teki `{status, updatedAt}` her durum değişiminde de güncellenir, ama bir kayıt en çok birkaç kez durum değiştirir. Bunların her biri ölçülmüş bir sorguya karşılık gelir; ölçümü olmayan indeks (örneğin `mongo-design.md` §6'daki `audit_logs {actorId, at}`, `reported_numbers {reportCount}`, `risk_events {'meta.category', ts}`) bugün onu kullanan bir sorgu olmadığı için kurulmadı.

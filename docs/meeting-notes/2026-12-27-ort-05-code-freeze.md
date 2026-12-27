# Toplantı Notu — `[ORT-05]` Kod Dondurma

- **Tarih:** 2026-12-27
- **Yöneten:** Kişi 2 (`@HasanMuslim`)
- **Durum:** Karar. Toplantı yapılmadı; Kişi 1 ve Kişi 4 notu #271'de onayladı. Çapraz test sonuçları aynı gün eklendi.
- **Amaç:** Dondurma anını, kapsam dışı kalanları ve `v1.0-rc1` öncesinde kalan işleri yazmak.

Teslim takvimi: SOA sunumu 28 Aralık Pazartesi, NoSQL sunumu 30 Aralık.

## 1. Dondurma anı

[25 Aralık'ta önerilen takvimde](https://github.com/aarda20056-dot/fraudshield/issues/65) dondurma 26 Aralık 12.00'ydi. Bu saat tutmadı: panel tasarımı (#259) ve adres kuralları (#261) 27 Aralık 15.37'de birleşti.

**Karar:** Kod, #259 ve #261'in birleştiği 27 Aralık 15.37'de dondurulmuş sayılır. O andan bu nota kadar `main`'e yalnız belge ve kanıt girdi. Bundan sonra yalnız şunlar girer:

- P0 ve P1 hata düzeltmeleri
- rapor, slayt, kanıt ve demo hazırlığı

## 2. Kapsam dışı

- **Yeni model:** Demo ve teslim sürümü `v1.0`. Yeniden eğitimle çıkan `v1.1` terfi kuralını geçmedi, yalnız gösterim içindir (#270).
- **P2 bulgular:** Teslimden önce düzeltilmez, kök [`README.md`](../../README.md#bilinen-sorunlar-ve-kısıtlar) içinde yazılıdır.

## 3. Çapraz test

| Kişi | Alan | Durum |
|---|---|---|
| Kişi 1 | Ön yüz | Yapıldı (27 Aralık): P0 ve P1 yok, bir P2 |
| Kişi 2 | ml-service (`grpcurl`) | Yapıldı (26 Aralık): bulgu yok |
| Kişi 3 | stats/admin uçları, mongosh betikleri | Yapıldı (26 Aralık): bir P1 (#242) |
| Kişi 4 | auth ve messages uçları | Yapıldı (27 Aralık): P0 ve P1 yok, dört P2 |
| Kişi 5 | İhbar ve bildirim akışı | Yapıldı (27 Aralık): P0 ve P1 yok, iki P2 |

Sonuçların ayrıntısı #65'in yorumlarındadır.

## 4. Bulgular

| Bulgu | Sınıf | Durum |
|---|---|---|
| `npm run nosql:evidence` 08'de duruyor (#242) | P1 | Kapandı (#243) |
| Dar telefonda çıkış düğmesi ekrandan taşıyor | P2 | Açık, README'de |
| Yalnız boşluktan oluşan ad 400 yerine 500 veriyor | P2 | Açık, README'de |
| Parola sınırı bayt yerine karakter sayıyor | P2 | Açık, README'de |
| Yarım kalmış emoji 400 yerine 502 veriyor | P2 | Açık, README'de |
| MongoDB kapalıyken giriş 500 veriyor | P2 | Açık, README'de |
| Tam seed'den hemen sonra ikinci ihbar durumu geç geliyor | P2 | Açık, README'de |
| SOAP servisi bilinmeyen öğede ham `TypeError` döndürüyor | P2 | Açık, README'de |

Açık P0 ya da P1 yok. Karttaki "en az 15 bulgu issue olarak kayda geçti" ölçütü karşılanmadı.

## 5. Kalanlar

Açık PR'lar birleşti (#263, #264, #267, #269, #270) ve beş çapraz test tamamlandı.

`v1.0-rc1` etiketi 31d1f52'ye atıldı ve temiz klonda `real` / `live` kurulum Kişi 2'nin bilgisayarında geçti (sonuç #65'in yorumlarında).

| Ne | Kim |
|---|---|
| Aynı etiketle demo makinesinde kurulum | Kişi 3 |

Etiketten sonra gereken her düzeltme `rc2`, `rc3` olarak etiketlenir.

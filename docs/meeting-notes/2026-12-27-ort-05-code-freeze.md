# Toplantı Notu — `[ORT-05]` Kod Dondurma

- **Tarih:** 2026-12-27
- **Yöneten:** Kişi 2 (`@HasanMuslim`)
- **Durum:** Öneri. Toplantı yapılmadı; not, PR'ı Kişi 1 ve Kişi 4 onaylayınca karar sayılır.
- **Amaç:** Dondurma anını, kapsam dışı kalanları ve `v1.0-rc1` öncesinde kalan işleri yazmak.

Teslim takvimi: SOA sunumu 28 Aralık Pazartesi, NoSQL sunumu 30 Aralık.

## 1. Dondurma anı

[25 Aralık'ta önerilen takvimde](https://github.com/aarda20056-dot/fraudshield/issues/65) dondurma 26 Aralık 12.00'ydi. Bu saat tutmadı: panel tasarımı (#259) ve adres kuralları (#261) 27 Aralık 15.37'de birleşti.

**Öneri:** Kod, #259 ve #261'in birleştiği 27 Aralık 15.37'de dondurulmuş sayılır. O andan bu nota kadar `main`'e yalnız belge ve kanıt girdi. Bundan sonra yalnız şunlar girer:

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
| Kişi 4 | auth ve messages uçları | Sonuç yazılmadı |
| Kişi 5 | İhbar ve bildirim akışı | Sonuç yazılmadı |

Sonuçların ayrıntısı #65'in yorumlarındadır.

## 4. Bulgular

| Bulgu | Sınıf | Durum |
|---|---|---|
| `npm run nosql:evidence` 08'de duruyor (#242) | P1 | Kapandı (#243) |
| Dar telefonda çıkış düğmesi ekrandan taşıyor | P2 | Açık, README'de |

Açık P0 ya da P1 yok. Karttaki "en az 15 bulgu issue olarak kayda geçti" ölçütü karşılanmadı.

## 5. `v1.0-rc1` öncesinde kalanlar

| Ne | Kim |
|---|---|
| #263, #264, #267, #269 ve #270'in onayı ve birleşmesi | Onaycılar, PR sahipleri |
| auth ve messages uçlarının çapraz testi | Kişi 4 |
| İhbar ve bildirim akışının çapraz testi | Kişi 5 |
| `v1.0-rc1` etiketi, ardından temiz klonda `real` / `live` kurulum | Kişi 2 |

Etiketten sonra gereken her düzeltme `rc2`, `rc3` olarak etiketlenir.

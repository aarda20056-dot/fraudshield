# Çalışma kuralları

## Dallar ve PR

- `main` korumalıdır: doğrudan push yok, her değişiklik PR ile ve en az 1 onayla girer.
- Dal adı: `k<no>/<kart-id>-kisa-ad`. Örnek: `k3/K3-05-soap-fault`, `k1/K1-01-proto`.
- PR başlığı kart kimliğiyle başlar: `[K3-05] SOAP Fault eşlemesi`.
- PR açıklamasında hangi kartın hangi alt adımlarının bittiği yazılır (şablon: `.github/pull_request_template.md`).
- Bir kişi yalnızca kendi klasörünü ya da modülünü doldurur (sahipler için kök `README.md`).
- Sözleşme dosyaları (`contracts/`) ve `docs/decisions.md` yalnızca PR ile ve ilgili kişilerin onayıyla değişir.
- Yeni ortam değişkeni gerekiyorsa `.env.example` dosyasına PR açılır. `.env` ve API anahtarları commit edilmez.

## Kararlar

- Kesin adlar ve kararlar `docs/decisions.md` dosyasındadır.
- Sohbette verilen teknik karar **aynı gün** bu dosyaya PR ile işlenir. Depoda olmayan karar geçerli sayılmaz.

## İletişim kanalı

- Kanal: _ilk toplantıda seçilecek (tek kanal)_
- Teknik sorular kanalda sorulur, cevap karar niteliğindeyse depoya işlenir.

## Haftalık durum toplantısı

- Gün ve saat: _ilk toplantıda sabitlenecek_
- Süre: en çok 30 dakika.
- Herkes üç soruya cevap verir: ne bitti, bu hafta ne yapılacak, engel ne.
- Toplantıyı yöneten kişi her hafta sırayla değişir (Kişi 1 → 2 → 3 → 4 → 5).
- Not `docs/meeting-notes/YYYY-MM-DD.md` olarak yazılır (şablon: `docs/meeting-notes/TEMPLATE.md`).

## Görev takibi

- Kartlar Trello panosunda ve GitHub issue olarak durur: https://trello.com/b/8bDoitUd
- Issue etiketleri: `stage-0` … `stage-5` (aşama), `person-1` … `person-5` ve `shared` (sorumlu).
- PR, ilgili issue'yu `Closes #<no>` ile kapatır.

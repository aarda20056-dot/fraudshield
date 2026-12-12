# Çalışma kuralları

## Dallar ve PR

- `main` dalına doğrudan push yok; her değişiklik PR ile ve kartındaki onaycıların onayıyla girer (aşağıda “Onay”).
- Dal adı: `k<no>/<kart-id>-kisa-ad`. Örnek: `k3/K3-05-soap-fault`, `k1/K1-01-proto`.
- PR başlığı kart kimliğiyle başlar: `[K3-05] SOAP Fault eşlemesi`.
- PR açıklamasında hangi kartın hangi alt adımlarının bittiği yazılır (şablon: `.github/pull_request_template.md`).
- Bir kişi yalnızca kendi klasörünü ya da modülünü doldurur (sahipler için kök `README.md`).
- Sözleşme dosyaları (`contracts/`) ve `docs/decisions.md` yalnızca PR ile ve ilgili kişilerin onayıyla değişir.
- Yeni ortam değişkeni gerekiyorsa `.env.example` dosyasına PR açılır. `.env` ve API anahtarları commit edilmez.

## Onay

- Her issue'da onaylaması gereken kişiler `approver-1` … `approver-5` etiketleriyle (Kişi 1 … Kişi 5) ve gövdedeki **Onay** satırıyla yazılıdır. Etiketi olmayan kartta herhangi bir ekip üyesinin onayı yeter.
- PR'ın kartı üç yerden bulunur: açıklamadaki `Closes #<no>`, başlıktaki kart kimliği (`[K3-05]`, `[K5-03..K5-07]`) ve başlıkta geçen issue numarası (`(#96)`). Birden çok karta bağlı PR'da hepsinin onaycıları gerekir.
- PR'da **approvals** denetimi, bu kişilerin hepsi onaylayana kadar kırmızı kalır ve eksik kişileri adıyla yazar. PR sahibi kendi PR'ını onaylayamaz; onaycı listesinde adı varsa kendisi sayılmaz. Değişiklik isteyen bir ekip üyesi de denetimi kırmızıya çevirir.
- Kırmızı denetimle birleştirilen PR ve `main`'e doğrudan push `main`'deki **Approvals** çalıştırmasını kırmızı yapar; iş akışı o değişikliği geri alan bir PR'ı (`revert/onaysiz-<sha>`) kendisi açar.
- Onaycıyı değiştirmek için issue'daki `approver-N` etiketi eklenir ya da kaldırılır; açık PR'ların denetimi kendiliğinden yenilenir. Kişi → GitHub hesabı eşlemesi `.github/approvers.json` dosyasındadır.
- Depo özel ve ücretsiz planda olduğu için GitHub dal koruması açılamıyor: birleştir düğmesi kırmızı denetimde de basılabilir. Kural bu denetimle ve geri alma PR'ıyla işler (`.github/workflows/approvals.yml`).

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
- Issue etiketleri: `stage-0` … `stage-5` (aşama), `person-1` … `person-5` ve `shared` (sorumlu), `approver-1` … `approver-5` (onaylayacak kişi).
- PR, ilgili issue'yu `Closes #<no>` ile kapatır.

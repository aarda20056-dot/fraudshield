# Çalışma kuralları

## Dallar ve PR

- `main` korumalıdır: doğrudan push yok; her değişiklik PR ile ve yeşil testlerle girer. Onay 27 Aralık 2026'dan beri zorunlu değildir (aşağıda “Onay”).
- Dal adı: `k<no>/<kart-id>-kisa-ad`. Örnek: `k3/K3-05-soap-fault`, `k1/K1-01-proto`.
- PR başlığı kart kimliğiyle başlar: `[K3-05] SOAP Fault eşlemesi`.
- PR açıklamasında hangi kartın hangi alt adımlarının bittiği yazılır (şablon: `.github/pull_request_template.md`).
- Bir kişi yalnızca kendi klasörünü ya da modülünü doldurur (sahipler için kök `README.md`).
- Sözleşme dosyaları (`contracts/`) ve `docs/decisions.md` yalnızca PR ile değişir; ilgili kişilerden inceleme istenir.
- Yeni ortam değişkeni gerekiyorsa `.env.example` dosyasına PR açılır. `.env` ve API anahtarları commit edilmez.

## Onay

- Teslim haftasında, 27 Aralık 2026'da, depo sahibinin kararıyla birleştirme için onay şartı kaldırıldı. O güne kadar her PR, kartındaki onaycıların hepsinin onayıyla giriyordu.
- Kartın onaycıları `approver-1` … `approver-5` etiketleriyle (Kişi 1 … Kişi 5) yazılıdır. Onlardan inceleme istemek hâlâ beklenir, ama birleştirmeyi durdurmaz. Kişi → GitHub hesabı eşlemesi `.github/approvers.json` dosyasındadır.
- `main`, `main-koruma` kural setiyle korunur (Settings → Rules → Rulesets): doğrudan push, zorla push ve dal silme reddedilir; zorunlu CI denetimleri yeşil olmadan birleştir düğmesi çalışmaz. Bunu yöneticiler dahil kimse atlayamaz.
- **Approvals** iş akışı (`.github/workflows/approvals.yml`) GitHub'da kapatıldı, dosyası duruyor. Onay şartı geri istenirse önce iş akışı açılır, sonra kural setine 1 onay ve `approvals` denetimi eklenir. İş akışı açıkken onaysız birleşen değişiklik için geri alma PR'ı açılır.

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

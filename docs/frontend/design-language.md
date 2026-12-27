# Dolandırıcılık Kalkanı Tasarım Dili

Bu belge, tanıtım sayfası (`K3-13`) ve Vuetify uygulama panelinin paylaştığı tek kaynak tasarım sistemini özetler (`K5-13`, #220).

## 1. Tek kaynak belirteç katmanı

Bütün renk, tipografi, köşe yarıçapı, kenarlık ve geçiş belirteçleri `frontend/src/assets/tokens/` altındadır:

- `tokens.css`: Varsayılan **koyu tema** belirteçleri (`:root`).
- `theme-light.css`: **Açık tema** geçersiz kılmaları (`html.fs-theme-light`, `html.fs-landing-light`).
- `index.css`: İki dosyayı sırayla içe aktarır (`main.js` ve `assets/landing/index.css` bunu kullanır).
- `palette.js`: Vuetify tema nesnesi (`fraudshieldDark`, `fraudshieldLight`) ve `<meta name="theme-color">` için aynı hex değerlerinin JS karşılığı.

Tanıtım sayfası alt bilgisi (`.foot`) `html.fs-landing-light .foot` kuralıyla iki temada da koyu kalır.

## 2. Tema kalıcılığı (tek anahtar)

Tanıtım sayfası ve panel tek bir `localStorage` anahtarını paylaşır:

- Anahtar: `fs_theme` (`'dark'` | `'light'`), varsayılan `'dark'`.
- Yönetici modül: `frontend/src/composables/useAppTheme.js`.
- Geriye dönük uyumluluk: `fs_theme` yoksa eski `fs_landing_theme` anahtarı bir kez okunur.
- Tanıtım sayfasında açık tema seçilip `/login` ya da panele geçildiğinde `html.fs-theme-light` sınıfı ve Vuetify `fraudshieldLight` teması korunur.

## 3. Renk paleti ve WCAG AA kontrast oranları

Tüm metin ve durum çiftleri WCAG AA normal metin eşiğini (`≥ 4.5:1`) sağlar. Hesaplama formülü WCAG 2.1 göreli parlaklık oranıdır.

| Anlam / Vuetify anahtarı | Koyu tema (`fraudshieldDark`) | Koyu kontrast | Açık tema (`fraudshieldLight`) | Açık kontrast |
| --- | --- | --- | --- | --- |
| Zemin (`background` / `--bg`) | `#090802` | — | `#f8f7f1` | — |
| Yüzey (`surface` / `--surface`) | `#15140f` | — | `#ffffff` | — |
| Birincil metin (`on-background` / `--ink`) | `#f5f5f5` | `18.39:1` (zemin) / `16.91:1` (yüzey) | `#12110c` | `17.61:1` (zemin) / `18.90:1` (yüzey) |
| İkincil metin (`--ink-3`) | `#9a9a96` | `6.53:1` (yüzey) | `#62615b` | `6.21:1` (yüzey) |
| Nane vurgu (`primary` / `--navy`) | `#c2eae0` (metin `#090802`) | `15.41:1` (zemin) / `14.17:1` (yüzey) / `15.41:1` (üstü) | `#0e6b5a` (metin `#ffffff`) | `5.98:1` (zemin) / `6.42:1` (yüzey) / `6.42:1` (üstü) |
| Düşük risk (`success` / `--green-700`) | `#2ce890` (metin `#090802`) | `12.46:1` (zemin) / `11.46:1` (yüzey) / `12.46:1` (üstü) | `#0c7a4b` (metin `#ffffff`) | `5.02:1` (zemin) / `5.38:1` (yüzey) / `5.38:1` (üstü) |
| Orta risk (`warning` / `--amber-700`) | `#e8cb2c` (metin `#090802`) | `12.42:1` (zemin) / `11.42:1` (yüzey) / `12.42:1` (üstü) | `#8a5a00` (metin `#ffffff`) | `5.52:1` (zemin) / `5.93:1` (yüzey) / `5.93:1` (üstü) |
| Yüksek risk (`error` / `--red-700`) | `#ff6a52` (metin `#090802`) | `7.10:1` (zemin) / `6.53:1` (yüzey) / `7.10:1` (üstü) | `#b42318` (metin `#ffffff`) | `6.13:1` (zemin) / `6.57:1` (yüzey) / `6.57:1` (üstü) |
| Bilgi (`info` / `--info-700`) | `#6ea8fe` (metin `#090802`) | `7.64:1` (yüzey) / `8.30:1` (üstü) | `#1d4ed8` (metin `#ffffff`) | `6.70:1` (yüzey) / `6.70:1` (üstü) |

## 4. Tipografi ölçeği

`Source Sans 3` ve `Lexend` kaldırılmıştır. Uygulama genelinde iki aile kullanılır:

- **Gövde ve başlıklar (`--f-body`, `--f-display`):** `Geist` (`400`, `500`, `600`, `700`, `800`).
- **Kod, ham SOAP zarfları ve sayılar (`--f-mono`):** `Geist Mono` (`400`, `500`, `700`).

Taban boyutlar:
- Tanıtım sayfası: `16px` (`html.fs-landing`).
- Panel: `18px` (erişilebilirlik önceliği; büyük yazı kipinde `21px`).
- Paylaşılan ölçek: `--fs-1` (`0.75rem`) → `--fs-10` (`1.45rem`).

## 5. Köşe yarıçapları ve kenarlıklar

Gölge (`elevation`) yerine keskin `--ring` iç kenarlığı kullanılır (`elevation: 0`):

- `--r-xs`: `2px`
- `--r-sm`: `3px` (odak halkası ve küçük etiketler)
- `--r-md`: `4px` (düğme, giriş alanı, rozet; Vuetify `rounded: 'sm'`)
- `--r-lg`: `6px`
- `--r-xl`: `8px` (kart; Vuetify `rounded: 'lg'`)
- `--r-2xl`: `10px` (diyalog; `--ring-2` + `--e3`)

## 6. Nane vurgu (`--navy`) ne zaman kullanılır?

Nane vurgu (`#c2eae0` koyu / `#0e6b5a` açık) nadir ve bilinçli kullanılmalıdır:

- **Kullan:** Birincil eylem düğmesi (CTA), etkin gezinme/sekme göstergesi, klavye odak halkası (`:focus-visible`), seçili giriş kenarlığı.
- **Kullanma:** Büyük kart zeminleri, gövde metni, dekoratif kenarlıklar, risk seviyesi bildirimleri (risk seviyeleri yalnızca yeşil/sarı/kırmızı renklerle gösterilir).

## 7. Panel yerleşimi

Panel, tanıtım sayfasının görünümünü sürdürür (`K5-15`):

- **Üst menü:** Geniş ekranda gezinme üst çubuktadır, yönetici sayfaları "Yönetici" listesindedir. 960 px'in altında çekmece ve alt gezinme açılır. Büyük yazı kipinde bu eşik yazı boyuyla birlikte büyür.
- **Arka plan:** `PanelBackdrop.vue` kenardaki nane ışığı (`--glow`) ve durağan ışık halkalarını çizer. Halkalar metnin arkasından geçmez: Mesaj Kontrol'de başlığı çevreler, diğer sayfalarda sağ kenardadır.
- **Mesaj Kontrol:** Form ve sonuç yan yanadır. Sonuç alanı boşken risk göstergesi ve tek bir örnek düğmesi, beklerken kontrol adımları görünür. Dar ekranda sonuç formun altına iner ve ekran oraya kayar.
- **Başlıklar:** `400` ağırlıkta, büyük ve sıkı aralıklıdır. `PageHeader` içindeki `tail` başlığın soluk devamıdır. Başlığın üstüne küçük etiket konmaz.
- **Listeler:** Kart yığını yerine tek çerçeve içinde satırlar (`.fs-rows`). Bilgi notu `.fs-note`, ayar satırı `.fs-setting` sınıfını kullanır.
- **İhbar et:** Orta ve yüksek riskte kırmızı dolu, düşük riskte çerçeveli düğmedir.
- **Giriş ve kayıt:** `AuthLayout` formun yanına `AuthShowcase` koyar: demo mesajları sırayla kontrol edilir, "Durdur" düğmesiyle durur, sunucuya istek atmaz.

## 8. Kalkan karakteri

`ShieldBuddy.vue`, tanıtım sayfasının alt çizimindeki karakterdir. Logoda yalnız yüzü (`face`) kullanılır; eski balonlu simgenin yerini almıştır (tanıtım sayfası ve `favicon.svg` dahil). `mood` yüzünü belirler: `idle`, `reading`, `low`, `medium`, `high`. Karakter süstür (`aria-hidden`): riski her zaman yanındaki metin söyler. Renkleri `--buddy-1` … `--buddy-5` belirteçlerinden gelir.

## 9. Hareket

- Ortak hareketler `assets/motion.css` içindedir. Hepsi `prefers-reduced-motion: no-preference` altındadır; hareket kapalıyken içerik aynı yerde ve görünür kalır.
- Asıl hareket sonucun gelişidir: halka çizilir, puan sayar, şüpheli ifadeler sırayla işaretlenir, arka plan risk rengini alır. Sonuç bu hareket için bekletilmez.
- Yalnız `transform`, `opacity`, `filter`, `clip-path` ve çizgi özellikleri canlandırılır; yerleşimi değiştiren özellik kullanılmaz.
- Arka plan ışığı risk rengindedir: yüksek kırmızı, orta sarı, düşük yeşil. Mesaj Kontrol gerçek sonucu, giriş ve kayıt sayfası yandaki örneği izler. Renk tek başına anlam taşımaz; risk her zaman yazıyla da söylenir.
- **Alçak ekran** (`max-height: 860px`, geniş yerleşim): Mesaj Kontrol, giriş ve kayıt sayfaları boşlukları daraltır; 1532×729 görünür alana üçü de kaydırmadan sığar.

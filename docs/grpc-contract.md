# gRPC sözleşmesi: ClassifierService (K1-01)

- **Dosya:** [`contracts/proto/classifier.proto`](../contracts/proto/classifier.proto)
- **Sahibi:** Kişi 1 (ml-service). İstemciyi Kişi 2 (gateway) yazar.
- **Paket ve servis:** `package fraudshield.v1`, `service ClassifierService { rpc ClassifyMessage(ClassifyRequest) returns (ClassifyResponse); }`
- **Adres:** compose içinde `ml-service:50051`, TLS yok (`insecure`).
- **Sağlık kontrolü:** sözleşmede ayrı RPC yoktur, standart `grpc.health.v1.Health/Check` kullanılır. Çalışan servis `SERVING` döner. Model ya da kalıp listesi açılışta yüklenemezse servis hiç açılmaz (süreç çıkış kodu 1 ile kapanır); istemci bağlanamaz ve `UNAVAILABLE` alır (gateway: 503 `ML_UNAVAILABLE`). SIGTERM ile kapanırken `NOT_SERVING` döner (K1-03).
- **Kaynak kararlar:** [`docs/decisions.md`](decisions.md) §2 ve §13.3.

## 1. 6 katmandaki yeri

| Katman | ml-service tarafı |
|---|---|
| 3. İş hizmeti | `ClassifierService` (gRPC) |
| 5. Bileşen gerçekleme | Python modeli ve ml-service kodu |
| 6. Operasyonel bileşenler | `model.joblib`, ml-service konteyneri, MongoDB |

## 2. Alanlar

### ClassifyRequest

| No | Alan | Tip | Anlamı |
|---|---|---|---|
| 1 | `message_id` | string | Gateway'deki `messages` kaydının kimliği. gRPC kanıtında iki tarafın logu bu değerle eşleştirilir. |
| 2 | `text` | string | Mesaj metni. Boş olamaz. 2.000 karakterden uzunsa servis ilk 2.000 karakteri sınıflandırır. |
| 3 | `sender` | string | Gönderen numara ya da adres. Sınıflandırmada kullanılmaz. |
| 4 | `channel` | string | `sms`, `whatsapp` ya da `email`. Değeri gateway doğrular, ml-service sınıflandırmada kullanmaz. |

### ClassifyResponse

| No | Alan | Tip | Anlamı |
|---|---|---|---|
| 1 | `label` | enum `Label` | Tahmin edilen sınıf. `LABEL_UNSPECIFIED` hiçbir yanıtta dönmez. |
| 2 | `risk_score` | int32 | 0-100 arası tam sayı. |
| 3 | `probabilities` | map<string, double> | Anahtarlar `normal`, `advertisement`, `fraud`. Değerler 0-1 arası, toplamları 1. |
| 4 | `triggers` | repeated `Trigger` | Eşleşen kalıplar. Eşleşme yoksa boş liste. |
| 5 | `model_version` | string | Yanıtı üreten model sürümü (`model_versions.version`), ör. `v1.0`. |

### Trigger

| No | Alan | Tip | Anlamı |
|---|---|---|---|
| 1 | `term` | string | Orijinal metinde eşleşen parça. Ön yüz vurgulamayı bu değeri metinde arayarak yapar. |
| 2 | `category` | string | Kalıbın `scam_patterns.categorySlug` değeri (bir `scam_categories` slug'ı). |
| 3 | `weight` | double | Kalıbın ağırlığı, 0-1 arası. |
| 4 | `pattern_code` | string | Kalıbın `scam_patterns.code` değeri, ör. `URG-001`. Gateway bunu `matchedPatternIds` alanına eşler. |

### Label

| Değer | No | Gateway'in çevirdiği değer |
|---|---|---|
| `LABEL_UNSPECIFIED` | 0 | (dönmez) |
| `LABEL_NORMAL` | 1 | `normal` |
| `LABEL_ADVERTISEMENT` | 2 | `advertisement` |
| `LABEL_FRAUD` | 3 | `fraud` |

## 3. Örnek istek ve yanıt

Örnekte alan adları `.proto` dosyasındaki gibi snake_case yazılmıştır (gateway `keepCase: true` ile aynı adları görür). Değerler örnektir.

**İstek**

```json
{
  "message_id": "6650a0000000000000000051",
  "text": "Değerli müşterimiz, hesabınız bloke edilmiştir. Açmak için https://guvenli-giris.example adresine girip şifrenizi giriniz.",
  "sender": "+905000000000",
  "channel": "sms"
}
```

**Yanıt**

```json
{
  "label": "LABEL_FRAUD",
  "risk_score": 93,
  "probabilities": { "normal": 0.07, "advertisement": 0.12, "fraud": 0.81 },
  "triggers": [
    { "term": "hesabınız bloke", "category": "urgency", "weight": 0.8, "pattern_code": "URG-002" },
    { "term": "şifrenizi giriniz", "category": "credential-request", "weight": 0.9, "pattern_code": "CRED-001" }
  ],
  "model_version": "v1.0"
}
```

**grpcurl ile deneme** (servis reflection açıkken, K1-03'ten sonra):

```bash
grpcurl -plaintext -d '{"message_id":"6650a0000000000000000051","text":"Hesabınız bloke edilmiştir","sender":"+905000000000","channel":"sms"}' \
  localhost:50051 fraudshield.v1.ClassifierService/ClassifyMessage
grpcurl -plaintext localhost:50051 grpc.health.v1.Health/Check
```

grpcurl çıktıda alan adlarını `.proto` dosyasındaki gibi snake_case yazar (`risk_score`, `model_version`). Girdide snake_case de camelCase de (`messageId`) kabul edilir. Gerçek çıktı örnekleri: [`services/ml-service/README.md`](../services/ml-service/README.md).

## 4. Hata kodları

| Durum | gRPC durum kodu | Gateway'in HTTP yanıtı (K2-06) |
|---|---|---|
| `text` boş ya da yalnız boşluk | `INVALID_ARGUMENT` | 400 `VALIDATION_ERROR` |
| Servise ulaşılamıyor (kapalı, bağlantı hatası; model ya da kalıplar açılışta yüklenemediği için servis açılmadı) | `UNAVAILABLE` (istemci tarafında oluşur) | 503 `ML_UNAVAILABLE` |
| 2 sn içinde yanıt yok | `DEADLINE_EXCEEDED` (istemci tarafında oluşur) | 504 `ML_TIMEOUT` |
| Beklenmeyen hata | `INTERNAL` | 502 `ML_BAD_RESPONSE` |
| Yanıt sözleşmeye uymuyor (`LABEL_UNSPECIFIED`, `risk_score` 0-100 dışında, boş `model_version`) | `OK` (gateway denetler) | 502 `ML_BAD_RESPONSE` |

Hata kodu adları `contracts/openapi/gateway.yaml` ile aynıdır.

Gateway yeniden deneme yapmaz. ML servisi kapalıysa bekleyen kayıt açılmaz ve sonradan yeniden analiz yapılmaz (decisions §2).

## 5. Sınırlar

- **Deadline:** istemci her çağrıda 2 sn deadline verir.
- **Metin sınırı:** 2.000 karakterden uzun metin hata vermez, servis ilk 2.000 karakteri sınıflandırır. `term` değerleri de bu bölümden gelir.

## 6. Gateway istemcisi (`@grpc/proto-loader`)

```js
const packageDefinition = protoLoader.loadSync('contracts/proto/classifier.proto', {
  keepCase: true,   // alan adları snake_case kalır: risk_score, pattern_code, model_version
  enums: String,    // label 'LABEL_FRAUD' gibi metin olarak gelir
  defaults: true,   // zorunlu: risk_score = 0 gibi 0 değerli alanlar ve boş triggers / map'ler ([] / {}) yanıtta eksik kalmaz
});
```

Üç seçenek de **zorunludur**. `defaults: true` olmadan eşleşme olmayan yanıtlarda `triggers` alanı hiç gelmez ve istemcide `undefined.map` hatası çıkar. Python sunucusu proto3 kuralı gereği varsayılan değerdeki alanları (`0`, boş dize, boş liste) tele hiç yazmaz; bu yüzden `risk_score` 0 olduğunda da alan `undefined` gelir ve `riskLevel` hesabı bozulur.

- `label` değerini gateway küçük harfe çevirir: `LABEL_FRAUD` → `fraud`.
- `riskLevel` bu sözleşmede **yoktur**. Gateway `risk_score` değerinden ve `settings` eşiklerinden (`risk.mediumThreshold` 40, `risk.highThreshold` 70) hesaplar: low 0-39, medium 40-69, high 70-100.
- `risk_score` hesabı (K1-07, `services/ml-service/app/classifier/risk.py`): `risk_score = min(100, round(100 * P(fraud) + bonus))`, `bonus = 20 * min(1, eşleşen kalıpların ağırlık toplamı)`. `P(fraud)` yanıttaki `probabilities["fraud"]` değeridir; bonus en çok +20'dir (tek bir 0,8 ağırlıklı kalıp +16). Bonus yanıtta dönen tetikleyicilerden hesaplanır; servis ağırlığa göre sıralanmış en çok 8 tetikleyici döner. `MODEL_BACKEND=stub` da aynı formülü sabit olasılıklarla kullanır.
- Bağlantı sonucu ve ihbar edilmiş numara `risk_score`'a ml-service'te katılmaz: link verdict `malicious` ise skoru en az `risk.highThreshold` değerine çeken gateway'dir (decisions §13.3). Eşiklerde yakalanan fraud ve yanlış alarm oranları: `services/ml-service/reports/risk-thresholds.md`.

## 7. Değişiklik kuralı

- Sözleşme ORT-02'de dondurulduktan sonra alan numaraları ve adları **değiştirilmez**, alan silinmez.
- Yeni ihtiyaçta yalnızca yeni numarayla alan eklenir (ör. `ClassifyResponse` için 6).
- Değişiklik `docs/decisions.md` başındaki kuralla PR üzerinden ve Kişi 2'nin onayıyla yapılır.

## 8. Python stub'ları

```bash
sh services/ml-service/scripts/gen_proto.sh
```

Komut `services/ml-service/gen/` altına `classifier_pb2.py` ve `classifier_pb2_grpc.py` dosyalarını üretir. Bu dosyalar git'e girmez. `gen/` klasörü PYTHONPATH'e eklenir. Kurulum adımları için: [`services/ml-service/README.md`](../services/ml-service/README.md).

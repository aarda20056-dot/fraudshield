# K1-09: NoSQL raporu için iki örnek pipeline (Kişi 4)

Çalıştırma: `mongosh "$MONGO_URI_ML_SERVICE"` (ml_service kullanıcısı, yalnız okuma). Çıktılar 2026-12-18T16:24Z tarihli yerel veritabanından.

## 1. Sınıf ve kaynağa göre örnek sayısı (`training_samples`)

```js
db.training_samples.aggregate([
  { $match: { datasetVersion: "dataset_v1" } },
  { $group: { _id: { label: "$label", source: "$source" }, n: { $sum: 1 } } },
  { $group: { _id: "$_id.label", bySource: { $push: { k: "$_id.source", v: "$n" } }, total: { $sum: "$n" } } },
  { $project: { _id: 0, label: "$_id", total: 1, bySource: { $arrayToObject: "$bySource" } } },
  { $sort: { label: 1 } }
]).forEach(d => print(JSON.stringify(d)))
```

Çıktı:

```json
{"total":2478,"label":"advertisement","bySource":{"collected":18,"turkish_sms":2460}}
{"total":255,"label":"fraud","bySource":{"collected":107,"synthetic":98,"turkish_sms":50}}
{"total":2286,"label":"normal","bySource":{"collected":69,"turkish_sms":2217}}
```

İki aşamalı `$group`: önce sınıf × kaynak, sonra sınıf başına `$arrayToObject` ile tek belge. `{label, split}` indeksi bölme bazlı sayımda kullanılır; burada `datasetVersion` süzgeciyle bütün sürüm taranır. Sonuç `docs/dataset.md` §9 sınıf × kaynak tablosuyla aynı.

## 2. Sürümler arası metrik karşılaştırması (`model_versions`)

```js
db.model_versions.aggregate([
  { $sort: { trainedAt: 1 } },
  { $setWindowFields: { sortBy: { trainedAt: 1 }, output: { prevF1: { $shift: { output: "$metrics.macroF1", by: -1 } } } } },
  { $project: { _id: 0, version: 1, isActive: 1, datasetVersion: 1, trainedAt: 1,
      macroF1: "$metrics.macroF1", fraudRecall: "$metrics.fraudRecall",
      fraudF1: { $first: { $filter: { input: "$metrics.perClass", cond: { $eq: ["$$this.label", "fraud"] } } } },
      deltaMacroF1: { $cond: [{ $eq: ["$prevF1", null] }, null, { $round: [{ $subtract: ["$metrics.macroF1", "$prevF1"] }, 4] }] } } },
  { $set: { fraudF1: "$fraudF1.f1" } }
]).forEach(d => print(JSON.stringify(d)))
```

Çıktı:

```json
{"version":"v1.0","datasetVersion":"dataset_v1","isActive":true,"trainedAt":"2026-12-18T15:49:17.000Z","macroF1":0.9048,"fraudRecall":0.7083,"fraudF1":0.7391,"deltaMacroF1":null}
```

`$setWindowFields` + `$shift` ile her sürümün macro-F1'i bir önceki sürümle karşılaştırılır (`deltaMacroF1`); `$filter` gömülü `perClass[]` dizisinden fraud satırını alır. Bugün tek sürüm (`v1.0`) olduğu için fark `null`; K1-10'da yeniden eğitilen sürüm eklenince dolacak.

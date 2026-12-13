// Yalnız mongosh'ta çalışan kanıt pipeline'ları (K4-06). REST'e gitmez; gateway kullanmaz.
//  - crossCheckPipeline: summary'yi ham kayıttan (analysis_results) yeniden sayan sağlama ($facet, $bucket)
//  - categoryTreePipeline: kategori ağacı alt düğümleri ve kalıp sayısı ($graphLookup)
//  - movingAveragePipeline: günlük sayıların 7 günlük hareketli ortalaması ($setWindowFields)
//  - rebuildDailyStatsPipeline: analysis_results'tan daily_stats'i yeniden hesaplayıp yazar ($merge)
'use strict';

const { TIME_ZONE, normalizeParams, weekWindow } = require('./window.js');

const count = { $sum: 1 };

/**
 * Sağlama: summary ile aynı pencerede analysis_results'u etiket, kanal ve risk puanı aralığına göre sayar.
 * Risk bantları settings'teki eşiklerden $bucket ile yeniden çizilir: [0, medium) low, [medium, high) medium,
 * [high, 100] high. Toplamlar summary ile birebir aynı olmalıdır.
 * @param {{weeks?: number, now?: Date, mediumThreshold: number, highThreshold: number}} input
 */
function crossCheckPipeline({ weeks, now, mediumThreshold, highThreshold }) {
  if (!(Number.isFinite(mediumThreshold) && Number.isFinite(highThreshold)
    && mediumThreshold > 0 && mediumThreshold < highThreshold && highThreshold <= 100)) {
    throw new RangeError('eşikler 0 < mediumThreshold < highThreshold ≤ 100 olmalı');
  }
  const p = normalizeParams({ weeks });
  const w = weekWindow(p.weeks, now);
  const BOUNDS = [0, mediumThreshold, highThreshold];
  return [
    { $match: { createdAt: { $gte: w.start, $lt: w.end } } },
    {
      $facet: {
        total: [{ $count: 'n' }],
        byLabel: [{ $group: { _id: '$label', n: count } }],
        // analysis_results kanal taşımaz; mesajdan alınır (messages._id indeksli).
        byChannel: [
          { $lookup: { from: 'messages', localField: 'messageId', foreignField: '_id', pipeline: [{ $project: { _id: 0, channel: 1 } }], as: 'm' } },
          { $group: { _id: { $ifNull: [{ $first: '$m.channel' }, 'missing'] }, n: count } },
        ],
        byRiskLevel: [
          {
            $bucket: {
              groupBy: '$riskScore',
              boundaries: [0, mediumThreshold, highThreshold, 101],
              default: 'out-of-range',
              output: { n: count },
            },
          },
          {
            $project: {
              // Kova alt sınırı → bant adı (0 → low, medium → medium, high → high); aralık dışı kova adını korur.
              _id: {
                $let: {
                  vars: { i: { $indexOfArray: [{ $literal: BOUNDS }, '$_id'] } },
                  in: { $cond: [{ $gte: ['$$i', 0] }, { $arrayElemAt: [{ $literal: ['low', 'medium', 'high'] }, '$$i'] }, '$_id'] },
                },
              },
              n: 1,
            },
          },
        ],
      },
    },
    {
      $project: {
        weeks: { $literal: p.weeks },
        total: { $ifNull: [{ $first: '$total.n' }, 0] },
        byLabel: { $arrayToObject: { $map: { input: '$byLabel', in: { k: '$$this._id', v: '$$this.n' } } } },
        byChannel: { $arrayToObject: { $map: { input: '$byChannel', in: { k: '$$this._id', v: '$$this.n' } } } },
        byRiskLevel: { $arrayToObject: { $map: { input: '$byRiskLevel', in: { k: '$$this._id', v: '$$this.n' } } } },
      },
    },
  ];
}

/**
 * $graphLookup: her kök kategori için alt ağaç (parentId zinciri, sınırsız derinlik) ve
 * alt ağaçtaki etkin kalıp sayısı. scam_categories üzerinde çalışır.
 */
function categoryTreePipeline() {
  return [
    { $match: { parentId: null } },
    {
      $graphLookup: {
        from: 'scam_categories',
        startWith: '$_id',
        connectFromField: '_id',
        connectToField: 'parentId',
        as: 'descendants',
        depthField: 'depth',
      },
    },
    {
      $lookup: {
        from: 'scam_patterns',
        let: { slugs: { $concatArrays: [['$slug'], '$descendants.slug'] } },
        pipeline: [{ $match: { $expr: { $in: ['$categorySlug', '$$slugs'] }, isActive: true } }, { $count: 'n' }],
        as: 'patterns',
      },
    },
    {
      $project: {
        _id: 0,
        slug: 1,
        name: 1,
        descendantCount: { $size: '$descendants' },
        maxDepth: { $toInt: { $max: '$descendants.depth' } }, // depthField NumberLong döner
        leaves: {
          $sortArray: {
            input: { $map: { input: { $filter: { input: '$descendants', cond: { $eq: ['$$this.level', 3] } } }, in: '$$this.slug' } },
            sortBy: 1,
          },
        },
        patternCount: { $ifNull: [{ $first: '$patterns.n' }, 0] },
      },
    },
    { $sort: { patternCount: -1, slug: 1 } },
  ];
}

/**
 * $setWindowFields: son `days` günün günlük sayısı, dolandırıcılık oranı ve 7 günlük hareketli ortalaması.
 * daily_stats üzerinde çalışır; pencere [-6, 0] belge (bugün dahil son 7 gün).
 */
function movingAveragePipeline({ days = 28, now } = {}) {
  const w = weekWindow(Math.ceil((days + 6) / 7) + 1, now); // ortalamanın ilk günleri için 6 gün fazlası
  return [
    { $match: { _id: { $gte: w.startDay, $lt: w.endDay } } },
    {
      $setWindowFields: {
        sortBy: { date: 1 },
        output: {
          avg7Count: { $avg: '$totals.count', window: { documents: [-6, 0] } },
          sum7Count: { $sum: '$totals.count', window: { documents: [-6, 0] } },
          sum7Fraud: { $sum: '$totals.label.fraud', window: { documents: [-6, 0] } },
          days7: { $count: {}, window: { documents: [-6, 0] } },
        },
      },
    },
    { $sort: { date: -1 } },
    { $limit: days },
    { $sort: { date: 1 } },
    {
      $project: {
        _id: 0,
        day: '$_id',
        count: '$totals.count',
        fraud: '$totals.label.fraud',
        avg7Count: { $round: ['$avg7Count', 1] },
        fraudRate7: { $cond: [{ $gt: ['$sum7Count', 0] }, { $round: [{ $divide: ['$sum7Fraud', '$sum7Count'] }, 3] }, 0] },
        days7: 1,
      },
    },
  ];
}

/**
 * $merge: analysis_results'tan günlük sayaçları (daily_stats.totals biçiminde) yeniden hesaplar ve
 * `into` hedefine yazar. Kanıt betiği hedef olarak ayrı bir deneme veritabanı verir; böylece canlı
 * daily_stats değişmez ve koleksiyon sayısı (24) bozulmaz. Kanal mesajdan alınır.
 * @param {{into: {db: string, coll: string}}} input
 */
function rebuildDailyStatsPipeline({ into }) {
  const day = { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: TIME_ZONE } };
  const is = (field, value) => ({ $sum: { $cond: [{ $eq: [field, value] }, 1, 0] } });
  return [
    { $lookup: { from: 'messages', localField: 'messageId', foreignField: '_id', pipeline: [{ $project: { _id: 0, channel: 1 } }], as: 'm' } },
    { $set: { channel: { $first: '$m.channel' } } },
    {
      $group: {
        _id: day,
        date: { $min: { $dateTrunc: { date: '$createdAt', unit: 'day', timezone: TIME_ZONE } } },
        count: count,
        riskScoreSum: { $sum: '$riskScore' },
        normal: is('$label', 'normal'),
        advertisement: is('$label', 'advertisement'),
        fraud: is('$label', 'fraud'),
        low: is('$riskLevel', 'low'),
        medium: is('$riskLevel', 'medium'),
        high: is('$riskLevel', 'high'),
        sms: is('$channel', 'sms'),
        whatsapp: is('$channel', 'whatsapp'),
        email: is('$channel', 'email'),
      },
    },
    {
      $project: {
        date: 1,
        totals: {
          count: '$count',
          riskScoreSum: '$riskScoreSum',
          label: { normal: '$normal', advertisement: '$advertisement', fraud: '$fraud' },
          riskLevel: { low: '$low', medium: '$medium', high: '$high' },
          channel: { sms: '$sms', whatsapp: '$whatsapp', email: '$email' },
        },
        rebuiltAt: '$$NOW',
      },
    },
    { $merge: { into, on: '_id', whenMatched: 'replace', whenNotMatched: 'insert' } },
  ];
}

module.exports = { crossCheckPipeline, categoryTreePipeline, movingAveragePipeline, rebuildDailyStatsPipeline };

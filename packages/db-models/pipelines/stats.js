// Dört stats ucunun aggregation pipeline üreticileri (K4-06). Saf fonksiyonlardır: veritabanına
// dokunmaz, yalnız pipeline dizisi döner. Aynı fonksiyonları iki yer kullanır:
//  - db/aggregations/*.mongosh.js (kanıt, mongosh --file)
//  - gateway stats modülü (K4-08): db.collection(STATS.<ad>.collection).aggregate(STATS.<ad>.build(...))
//
// Kurallar (docs/plan/person-4.md K4-06, docs/decisions.md §13.3):
//  - Kaynaklar sabit: summary ← daily_stats, weekly-by-category ← risk_events,
//    top-reported-numbers ← complaints + reported_numbers, malicious-domains ← messages.links[].
//  - Yalnız yerleşik operatörler; $function / $accumulator yok (onlar K4-07'de, yalnız mongosh).
//  - $match başta (indeks kullanabilsin), $lookup yabancı alanı indeksli
//    (model_versions.version, scam_categories.slug, reported_numbers.number, blacklisted_domains.domain).
//  - Her pipeline TEK belge döner ve bu belge REST yanıt gövdesinin kendisidir
//    (contracts/openapi/gateway.yaml: StatsSummary, StatsWeeklyByCategory, StatsTopReportedNumbers,
//    StatsMaliciousDomains). Veri yoksa da tek belge döner (sıfırlar / boş dizi): $match'ten sonraki
//    işler $facet içinde yapılır, $facet girdi boş olsa bile bir belge üretir.
'use strict';

const { TIME_ZONE, normalizeParams, weekWindow, weekStartOf } = require('./window.js');

const lit = (value) => ({ $literal: value });
const first = (arrayExpr, fallback = null) => ({ $ifNull: [{ $first: arrayExpr }, fallback] });

/**
 * /stats/summary: özet kutucukları.
 * daily_stats (gün kovası) → $match (_id gün aralığı) → $group → $lookup model_versions → $project.
 * 50.000 mesaj yerine en çok 182 günlük belge okunur (bucket deseni).
 */
function summaryPipeline({ weeks, now } = {}) {
  const p = normalizeParams({ weeks });
  const w = weekWindow(p.weeks, now);
  const sum = (field) => ({ $sum: `$totals.${field}` });
  const read = (field) => ({ $ifNull: [`$t.${field}`, 0] });
  return [
    { $match: { _id: { $gte: w.startDay, $lt: w.endDay } } },
    {
      $facet: {
        t: [{
          $group: {
            _id: null,
            total: sum('count'),
            normal: sum('label.normal'),
            advertisement: sum('label.advertisement'),
            fraud: sum('label.fraud'),
            low: sum('riskLevel.low'),
            medium: sum('riskLevel.medium'),
            high: sum('riskLevel.high'),
          },
        }],
      },
    },
    { $set: { t: first('$t', {}) } },
    {
      $lookup: {
        from: 'model_versions',
        pipeline: [{ $match: { isActive: true } }, { $project: { _id: 0, version: 1 } }, { $limit: 1 }],
        as: 'mv',
      },
    },
    {
      $project: {
        _id: 0,
        weeks: lit(p.weeks),
        total: read('total'),
        byLabel: { normal: read('normal'), advertisement: read('advertisement'), fraud: read('fraud') },
        byRiskLevel: { low: read('low'), medium: read('medium'), high: read('high') },
        fraudRate: {
          $cond: [{ $gt: [read('total'), 0] }, { $round: [{ $divide: [read('fraud'), read('total')] }, 3] }, 0],
        },
        activeModelVersion: first('$mv.version'),
      },
    },
  ];
}

/**
 * /stats/weekly-by-category: haftalık kategori dağılımı (yığılmış sütun).
 * risk_events (time-series) → $match (ts, label fraud) → $group {hafta, kategori} → $group kategori
 * → $lookup scam_categories (ad, üst kategori) → boş haftaları 0 ile doldur → $sort.
 * Yalnız `fraud` etiketli olaylar sayılır: normal ve reklam mesajlarının kategorisi çoğunlukla 'other'
 * olduğundan dahil edilseler grafik 'other' çubuğundan ibaret kalır.
 */
function weeklyByCategoryPipeline({ weeks, now } = {}) {
  const p = normalizeParams({ weeks });
  const w = weekWindow(p.weeks, now);
  return [
    { $match: { ts: { $gte: w.start, $lt: w.end }, 'meta.label': 'fraud' } },
    {
      $facet: {
        series: [
          { $group: { _id: { week: weekStartOf('$ts'), category: '$meta.category' }, count: { $sum: 1 } } },
          { $group: { _id: '$_id.category', weeks: { $push: { k: '$_id.week', v: '$count' } }, total: { $sum: '$count' } } },
          {
            $lookup: {
              from: 'scam_categories',
              localField: '_id',
              foreignField: 'slug',
              pipeline: [{ $project: { _id: 0, name: 1, ancestors: 1 } }],
              as: 'cat',
            },
          },
          { $sort: { total: -1, _id: 1 } },
          {
            $project: {
              _id: 0,
              slug: '$_id',
              name: first('$cat.name', '$_id'),
              // ancestors kökten aşağı sıralı; son eleman doğrudan üst kategori, kök düğümde null.
              parentSlug: { $ifNull: [{ $last: first('$cat.ancestors', []) }, null] },
              counts: {
                $map: {
                  input: lit(w.weekStarts),
                  as: 'ws',
                  in: {
                    $let: {
                      vars: { i: { $indexOfArray: ['$weeks.k', '$$ws'] } },
                      in: { $cond: [{ $gte: ['$$i', 0] }, { $arrayElemAt: ['$weeks.v', '$$i'] }, 0] },
                    },
                  },
                },
              },
            },
          },
        ],
      },
    },
    { $project: { weeks: lit(p.weeks), weekStarts: lit(w.weekStarts), series: '$series' } },
  ];
}

/**
 * Numara maskesi (KVKK): '+905550001023' → '+90 5** *** ** 23'.
 * İlk 3 karakter (ülke kodu), 4. karakter, ardından yalnız son iki hane görünür.
 */
const maskNumber = (expr) => ({
  $concat: [
    { $substrCP: [expr, 0, 3] }, ' ', { $substrCP: [expr, 3, 1] }, '** *** ** ',
    { $substrCP: [expr, { $subtract: [{ $strLenCP: expr }, 2] }, 2] },
  ],
});

/**
 * /stats/top-reported-numbers: en çok ihbar edilen numaralar (yatay çubuk).
 * complaints → $match (createdAt) → $group {numara, hafta} → $group numara (toplam, weeks[]) → $sort
 * → $limit → $lookup reported_numbers (tüm zamanlar sayacı) → maskele.
 */
function topReportedNumbersPipeline({ weeks, limit, now } = {}) {
  const p = normalizeParams({ weeks, limit });
  const w = weekWindow(p.weeks, now);
  return [
    { $match: { createdAt: { $gte: w.start, $lt: w.end }, reportedNumber: { $type: 'string' } } },
    {
      $facet: {
        items: [
          { $group: { _id: { number: '$reportedNumber', week: weekStartOf('$createdAt') }, count: { $sum: 1 } } },
          { $sort: { '_id.week': 1 } },
          {
            $group: {
              _id: '$_id.number',
              total: { $sum: '$count' },
              weeks: { $push: { weekStart: '$_id.week', count: '$count' } },
            },
          },
          { $sort: { total: -1, _id: 1 } },
          { $limit: p.limit },
          {
            $lookup: {
              from: 'reported_numbers',
              localField: '_id',
              foreignField: 'number',
              pipeline: [{ $project: { _id: 0, reportCount: 1, firstReportedAt: 1 } }],
              as: 'rn',
            },
          },
          {
            $project: {
              _id: 0,
              maskedNumber: maskNumber('$_id'),
              total: '$total',
              weeks: '$weeks',
              // Sözleşmede ikisi de isteğe bağlı ama null olamaz: reported_numbers kaydı yoksa alan hiç yazılmaz.
              reportCount: first('$rn.reportCount', '$$REMOVE'),
              firstReportedAt: first('$rn.firstReportedAt', '$$REMOVE'),
            },
          },
        ],
      },
    },
    { $project: { weeks: lit(p.weeks), limit: lit(p.limit), items: '$items' } },
  ];
}

// Şema://[kullanıcı@]ALAN.ADI[:port][/?#...] → ALAN.ADI
const HOST_REGEX = '^[a-z][a-z0-9+.-]*://(?:[^/?#@]*@)?([^/:?#]+)';

/**
 * /stats/malicious-domains: mesajlardaki zararlı alan adları (yatay çubuk).
 * messages → $match (createdAt, en az bir malicious link) → $unwind links → $match verdict
 * → $regexFind ile alan adı → $group → $sort → $limit → $lookup blacklisted_domains.
 */
function maliciousDomainsPipeline({ weeks, limit, now } = {}) {
  const p = normalizeParams({ weeks, limit });
  const w = weekWindow(p.weeks, now);
  return [
    { $match: { createdAt: { $gte: w.start, $lt: w.end }, 'links.verdict': 'malicious' } },
    {
      $facet: {
        items: [
          { $unwind: '$links' },
          { $match: { 'links.verdict': 'malicious' } },
          {
            $project: {
              _id: 0,
              domain: {
                $toLower: { $first: { $ifNull: [{ $getField: { field: 'captures', input: {
                  $regexFind: { input: '$links.url', regex: HOST_REGEX, options: 'i' },
                } } }, [null]] } },
              },
            },
          },
          { $match: { domain: { $type: 'string', $ne: '' } } },
          { $group: { _id: '$domain', count: { $sum: 1 } } },
          { $sort: { count: -1, _id: 1 } },
          { $limit: p.limit },
          {
            $lookup: {
              from: 'blacklisted_domains',
              localField: '_id',
              foreignField: 'domain',
              // Aynı alan adı hem seed hem safe_browsing kaydında olabilir (#105): kalıcı olan seed önce.
              pipeline: [{ $match: { isActive: true } }, { $sort: { source: -1 } }, { $limit: 1 }, { $project: { _id: 0, source: 1 } }],
              as: 'bl',
            },
          },
          {
            $project: {
              _id: 0,
              domain: '$_id',
              count: '$count',
              isBlacklisted: { $gt: [{ $size: '$bl' }, 0] },
              blacklistSource: first('$bl.source'),
            },
          },
        ],
      },
    },
    { $project: { weeks: lit(p.weeks), limit: lit(p.limit), items: '$items' } },
  ];
}

/**
 * Uç adı → kaynak koleksiyon ve üretici. K4-08'deki gateway ve kanıt betikleri bu tabloyu kullanır.
 * Sıra ön yüzdeki dört bileşenle aynı (docs/nosql/stats-mapping.md).
 */
const STATS = Object.freeze({
  summary: Object.freeze({ path: '/stats/summary', collection: 'daily_stats', build: summaryPipeline }),
  'weekly-by-category': Object.freeze({ path: '/stats/weekly-by-category', collection: 'risk_events', build: weeklyByCategoryPipeline }),
  'top-reported-numbers': Object.freeze({ path: '/stats/top-reported-numbers', collection: 'complaints', build: topReportedNumbersPipeline }),
  'malicious-domains': Object.freeze({ path: '/stats/malicious-domains', collection: 'messages', build: maliciousDomainsPipeline }),
});

module.exports = {
  STATS,
  TIME_ZONE,
  summaryPipeline,
  weeklyByCategoryPipeline,
  topReportedNumbersPipeline,
  maliciousDomainsPipeline,
  HOST_REGEX,
};

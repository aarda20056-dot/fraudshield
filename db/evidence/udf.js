// K4-07: kullanıcı tanımlı fonksiyonların (UDF) tek yeri. Yalnız mongosh kanıt betikleri içindir;
// REST'e giden pipeline'lara (packages/db-models/pipelines) GİRMEZ, orada yalnız yerleşik operatörler var
// (koruma testi: packages/db-models/test/pipelines.test.js).
//
// Yükleme (mongosh):  load('/repo/db/evidence/udf.js')   ya da ~/.mongoshrc.js içine aynı satır.
// Yükleyince iki global gelir:
//   fraudshieldUdf  $function / $accumulator gövdeleri ve onları kuran ifade üreticileri
//   fraudshield     kabuk yardımcıları: userSummary(email), weeklyReport(weekStart)
//
// Not: MongoDB 8.0'dan itibaren $function, $accumulator ve $where kullanımdan kaldırıldı (deprecated) ve
// çalıştıklarında sunucu uyarı loglar. Proje 7.0 kullanıyor; ayrıntı docs/nosql/udf.md.
/* global db, print */
'use strict';

/* eslint-disable no-var */
var fraudshieldUdf = (function build() {
  // ---------- $function gövdeleri (sunucuda, MozJS içinde çalışır; dış değişken göremez) ----------

  /** riskScore → bant. Eşikler argümandır (settings'ten okunur): [0, medium) low, [medium, high) medium, [high, 100] high. */
  function riskLevel(score, medium, high) {
    if (score === null || score === undefined) return null;
    if (score >= high) return 'high';
    if (score >= medium) return 'medium';
    return 'low';
  }

  /** '+905550001047' → '+90 5** *** ** 47'. İlk 3 karakter (ülke kodu), 4. karakter ve son iki hane görünür. */
  function maskPhone(number) {
    if (typeof number !== 'string' || number.length < 6) return null;
    return number.slice(0, 3) + ' ' + number.charAt(3) + '** *** ** ' + number.slice(-2);
  }

  // ---------- $accumulator: kategori başına en sık tetikleyici terimler ----------
  // Sunucunun JS motoru toLocaleLowerCase('tr') yerel ayarını uygulamıyor (07-udf/01-udf-demo.txt:
  // 'İSTANBUL IŞIK' → 'i̇stanbul işik'). Bu yüzden İ → i ve I → ı açıkça eşlenir, sonra toLowerCase().

  // Sayaç anahtarları 't:' önekiyle tutulur: düz nesnede 'constructor' gibi terimler prototipten gelen
  // değeri okur, '__proto__' ise hiç anahtar olmaz (#146 incelemesi). Önekli anahtar her zaman kendi
  // özelliğidir ve durum BSON'a yazılıp okununca (accumulate ile merge arasında) da aynı kalır.
  // Object.create(null) bu yüzden yetmez: BSON'dan dönen nesnenin prototipi yine Object.prototype'tır.

  function topTermsInit() {
    return { counts: {} };
  }

  function topTermsAccumulate(state, term) {
    if (typeof term !== 'string') return state;
    var word = term.replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase().trim();
    if (word.length === 0) return state;
    var key = 't:' + word;
    var has = Object.prototype.hasOwnProperty.call(state.counts, key);
    state.counts[key] = (has ? state.counts[key] : 0) + 1;
    return state;
  }

  function topTermsMerge(a, b) {
    var keys = Object.keys(b.counts);
    for (var i = 0; i < keys.length; i++) {
      var has = Object.prototype.hasOwnProperty.call(a.counts, keys[i]);
      a.counts[keys[i]] = (has ? a.counts[keys[i]] : 0) + b.counts[keys[i]];
    }
    return a;
  }

  function topTermsFinalize(state) {
    return Object.keys(state.counts)
      .map(function toPair(key) { return { term: key.slice(2), count: state.counts[key] }; })
      .sort(function byCount(x, y) { return y.count - x.count || (x.term < y.term ? -1 : 1); })
      .slice(0, 10);
  }

  // ---------- İfade üreticileri (pipeline içine konacak nesneler) ----------

  /** {$function} ile riskLevel: args [riskScore ifadesi, medium, high]. */
  function riskLevelExpr(scoreExpr, medium, high) {
    return { $function: { body: riskLevel.toString(), args: [scoreExpr, medium, high], lang: 'js' } };
  }

  /** {$function} ile maskPhone. */
  function maskPhoneExpr(numberExpr) {
    return { $function: { body: maskPhone.toString(), args: [numberExpr], lang: 'js' } };
  }

  /** {$accumulator}: init → accumulate → merge → finalize. */
  function topTermsAccumulator(termExpr) {
    return {
      $accumulator: {
        init: topTermsInit.toString(),
        accumulate: topTermsAccumulate.toString(),
        accumulateArgs: [termExpr],
        merge: topTermsMerge.toString(),
        finalize: topTermsFinalize.toString(),
        lang: 'js',
      },
    };
  }

  /** Aynı bant hesabının yerleşik karşılığı ($switch); süre karşılaştırması için. */
  function riskLevelSwitch(scoreExpr, medium, high) {
    return {
      $switch: {
        branches: [
          { case: { $gte: [scoreExpr, high] }, then: 'high' }, // NOSONAR: $switch söz dizimi 'then' anahtarı ister
          { case: { $gte: [scoreExpr, medium] }, then: 'medium' }, // NOSONAR
        ],
        default: 'low',
      },
    };
  }

  /** settings koleksiyonundaki eşikler (yoksa varsayılan 40 / 70). */
  function thresholds(target) {
    var get = function get(key, fallback) {
      var doc = target.settings.findOne({ _id: key });
      return doc ? doc.value : fallback;
    };
    return { medium: get('risk.mediumThreshold', 40), high: get('risk.highThreshold', 70) };
  }

  return {
    riskLevel: riskLevel,
    maskPhone: maskPhone,
    topTermsInit: topTermsInit,
    topTermsAccumulate: topTermsAccumulate,
    topTermsMerge: topTermsMerge,
    topTermsFinalize: topTermsFinalize,
    riskLevelExpr: riskLevelExpr,
    maskPhoneExpr: maskPhoneExpr,
    topTermsAccumulator: topTermsAccumulator,
    riskLevelSwitch: riskLevelSwitch,
    thresholds: thresholds,
  };
}());

// ---------- Kabuk yardımcıları (istemcide, mongosh içinde çalışır) ----------
var fraudshield = (function helpers() { // eslint-disable-line no-unused-vars
  var DB_NAME = 'fraudshield';
  var target = function target() { return db.getSiblingDB(DB_NAME); };

  /**
   * Bir kullanıcının özeti: profil (parola özeti yok), mesaj sayıları, ihbarlar, aile grubu.
   * @param {string} email
   */
  function userSummary(email) {
    var d = target();
    var user = d.users.findOne({ email: email }, { passwordHash: 0 });
    if (!user) return { email: email, found: false };
    var counts = d.messages.aggregate([
      { $match: { userId: user._id } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          fraud: { $sum: { $cond: [{ $eq: ['$analysis.label', 'fraud'] }, 1, 0] } },
          highRisk: { $sum: { $cond: [{ $eq: ['$analysis.riskLevel', 'high'] }, 1, 0] } },
          lastAt: { $max: '$createdAt' },
        },
      },
    ]).toArray()[0] || { total: 0, fraud: 0, highRisk: 0, lastAt: null };
    var complaints = d.complaints.aggregate([
      { $match: { userId: user._id } },
      { $group: { _id: '$status', n: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]).toArray();
    var group = d.family_groups.findOne({ 'members.userId': user._id }, { name: 1, members: 1 });
    var member = group ? group.members.find(function mine(m) { return String(m.userId) === String(user._id); }) : null;
    return {
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      createdAt: user.createdAt,
      messages: { total: counts.total, fraud: counts.fraud, highRisk: counts.highRisk, lastAt: counts.lastAt },
      complaints: Object.fromEntries(complaints.map(function pair(c) { return [c._id, c.n]; })),
      family: group ? { groupId: group._id, role: member && member.role, memberCount: group.members.length } : null,
    };
  }

  /**
   * Bir haftanın raporu: dört stats pipeline'ı (K4-06) o haftaya (weeks = 1) uygulanır, risk bantları
   * ayrıca $function riskLevel ile analysis_results'tan yeniden sayılır.
   * @param {string} weekStart 'YYYY-MM-DD' (o haftanın herhangi bir günü olabilir; pazartesiye yuvarlanır)
   */
  function weeklyReport(weekStart) {
    var repo = (typeof process !== 'undefined' && process.env.REPO_DIR) || '/repo';
    var P = require(repo + '/packages/db-models/pipelines/index.js');
    var d = target();
    var now = P.istanbulMidnight(weekStart);
    if (Number.isNaN(now.getTime())) throw new Error('weekStart YYYY-MM-DD olmalı: ' + weekStart);
    var win = P.weekWindow(1, now);
    var run = function run(name) {
      var s = P.STATS[name];
      return d.getCollection(s.collection).aggregate(s.build({ weeks: 1, limit: 5, now: now })).toArray()[0];
    };
    var t = fraudshieldUdf.thresholds(d);
    var bands = d.analysis_results.aggregate([
      { $match: { createdAt: { $gte: win.start, $lt: win.end } } },
      { $group: { _id: fraudshieldUdf.riskLevelExpr('$riskScore', t.medium, t.high), n: { $sum: 1 } } },
      { $sort: { _id: 1 } },
    ]).toArray();
    var summary = run('summary');
    return {
      week: win.weekStarts[0],
      summary: { total: summary.total, byLabel: summary.byLabel, fraudRate: summary.fraudRate },
      riskBandsByFunction: Object.fromEntries(bands.map(function pair(b) { return [b._id, b.n]; })),
      topCategories: run('weekly-by-category').series.slice(0, 5).map(function cat(s) { return { slug: s.slug, count: s.counts[0] }; }),
      topReportedNumbers: run('top-reported-numbers').items.map(function num(i) { return { maskedNumber: i.maskedNumber, total: i.total }; }),
      topMaliciousDomains: run('malicious-domains').items.map(function dom(i) { return { domain: i.domain, count: i.count }; }),
    };
  }

  return { userSummary: userSummary, weeklyReport: weeklyReport };
}());

if (typeof print === 'function') print('udf.js yüklendi: fraudshieldUdf, fraudshield.userSummary(email), fraudshield.weeklyReport(weekStart)');

// recordAnalysisStats(): her analizden sonra istatistik koleksiyonlarını günceller (K4-04).
//  - daily_stats: günün belgesine $inc ile upsert (bucket deseni, _id 'YYYY-MM-DD', Europe/Istanbul)
//  - risk_events: olay başına bir belge (time-series)
// Çağıran: gateway messages modülü (Kişi 2), `persist` adımında. riskLevel ve category burada
// HESAPLANMAZ; gateway hazır değer verir (riskLevel settings eşiklerinden, category en yüksek
// ağırlıklı tetikleyicinin categorySlug'ı, tetikleyici yoksa 'other').
//
// Mongoose modeli kullanmaz, sürücü seviyesinde iki işlem yapar. Böylece resmî `mongodb` sürücüsüyle
// bağlanan bir servis de kendi Db nesnesini verebilir: recordAnalysisStats(input, { db }).
'use strict';

const mongoose = require('mongoose');
const E = require('../enums.js');

const TIME_ZONE = 'Europe/Istanbul';
const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;

const dayParts = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  second: '2-digit', hourCycle: 'h23',
});

/**
 * Bir anın İstanbul takvimindeki günü ve saati.
 * @param {Date} at
 * @returns {{day: string, hour: string, dayStart: Date}} day 'YYYY-MM-DD', hour '00'-'23',
 *   dayStart o günün İstanbul gece yarısı (UTC Date; ör. 2026-12-09 → 2026-12-08T21:00:00Z)
 */
function istanbulDay(at) {
  const p = Object.fromEntries(dayParts.formatToParts(at).map(({ type, value }) => [type, value]));
  const day = `${p.year}-${p.month}-${p.day}`;
  // O andaki saat farkı (Türkiye 2016'dan beri sabit +03:00, ama tarihe göre hesaplanır).
  const wallClock = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second);
  const offsetMs = wallClock - Math.floor(at.getTime() / 1000) * 1000;
  const dayStart = new Date(Date.UTC(+p.year, +p.month - 1, +p.day) - offsetMs);
  return { day, hour: p.hour, dayStart };
}

function check(condition, message) {
  if (!condition) throw new TypeError(`recordAnalysisStats: ${message}`);
}

/** Girdiyi doğrular ve normalleştirir. risk_events'in sunucu doğrulayıcısı yok; denetim burada. */
function normalize(input) {
  check(input && typeof input === 'object', 'girdi nesne olmalı');
  const { label, riskLevel, riskScore, channel } = input;
  const category = input.category ?? E.DEFAULT_CATEGORY;
  const at = input.at === undefined ? new Date() : new Date(input.at);
  check(E.LABELS.includes(label), `label ${E.LABELS.join('|')} olmalı (gelen: ${label})`);
  check(E.RISK_LEVELS.includes(riskLevel), `riskLevel ${E.RISK_LEVELS.join('|')} olmalı (gelen: ${riskLevel})`);
  check(E.CHANNELS.includes(channel), `channel ${E.CHANNELS.join('|')} olmalı (gelen: ${channel})`);
  check(Number.isFinite(riskScore) && riskScore >= 0 && riskScore <= 100, `riskScore 0-100 olmalı (gelen: ${riskScore})`);
  check(typeof category === 'string' && SLUG.test(category), `category bir categorySlug olmalı (gelen: ${category})`);
  check(!Number.isNaN(at.getTime()), 'at geçerli bir tarih olmalı');
  return { label, riskLevel, riskScore, channel, category, at };
}

/**
 * @typedef {object} AnalysisStatsInput
 * @property {'normal'|'advertisement'|'fraud'} label
 * @property {'low'|'medium'|'high'} riskLevel gateway'in hesapladığı bant
 * @property {number} riskScore 0-100
 * @property {'sms'|'whatsapp'|'email'} channel
 * @property {string} [category] categorySlug; verilmezse 'other'
 * @property {Date|string|number} [at] analiz anı (messages.createdAt ile aynı olmalı); verilmezse şimdi
 */

/**
 * @param {AnalysisStatsInput} input
 * @param {{db?: {collection: Function}}} [options] db verilmezse mongoose'un açık bağlantısı kullanılır
 * @returns {Promise<{day: string, hour: string}>} yazılan günün _id'si ve saat anahtarı
 */
async function recordAnalysisStats(input, { db } = {}) {
  const v = normalize(input);
  const target = db ?? mongoose.connection.db;
  if (!target) throw new Error('recordAnalysisStats: MongoDB bağlantısı yok (önce connect() ya da { db } verin)');
  const { day, hour, dayStart } = istanbulDay(v.at);

  await target.collection('daily_stats').updateOne(
    { _id: day },
    {
      $setOnInsert: { date: dayStart },
      $inc: {
        'totals.count': 1,
        'totals.riskScoreSum': v.riskScore,
        [`totals.label.${v.label}`]: 1,
        [`totals.riskLevel.${v.riskLevel}`]: 1,
        [`totals.channel.${v.channel}`]: 1,
        [`hourly.${hour}.count`]: 1,
        [`hourly.${hour}.fraud`]: v.label === 'fraud' ? 1 : 0,
      },
      $currentDate: { updatedAt: true },
    },
    { upsert: true },
  );

  await target.collection('risk_events').insertOne({
    ts: v.at,
    meta: { label: v.label, riskLevel: v.riskLevel, channel: v.channel, category: v.category },
    riskScore: v.riskScore,
  });

  return { day, hour };
}

/** Bir Db'ye bağlı sürüm: createAnalyzer({ recordAnalysisStats: createStatsRecorder(db) }) */
function createStatsRecorder(db) {
  return (input) => recordAnalysisStats(input, { db });
}

module.exports = { recordAnalysisStats, createStatsRecorder, istanbulDay, TIME_ZONE };

// Stats uçlarının ortak parametreleri ve hafta penceresi (K4-06).
// Hiçbir pakete bağımlı değildir: mongosh betikleri (db/aggregations) de require ile alır.
'use strict';

const TIME_ZONE = 'Europe/Istanbul';
const DAY_MS = 24 * 60 * 60 * 1000;

// §13.3 ve §13.5: weeks varsayılan 8 (1-26), limit varsayılan 10 (1-50).
const PARAMS = Object.freeze({
  weeks: Object.freeze({ default: 8, min: 1, max: 26 }),
  limit: Object.freeze({ default: 10, min: 1, max: 50 }),
});

/** $dateTrunc ayarı: hafta pazartesi başlar, gün sınırı İstanbul'dur. */
const WEEK_TRUNC = Object.freeze({ unit: 'week', startOfWeek: 'monday', timezone: TIME_ZONE });

const parts = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  second: '2-digit', hourCycle: 'h23',
});

function wallClock(at) {
  const p = Object.fromEntries(parts.formatToParts(at).map(({ type, value }) => [type, value]));
  return { y: +p.year, m: +p.month, d: +p.day, hh: +p.hour, mm: +p.minute, ss: +p.second };
}

/** O andaki İstanbul saat farkı (ms). Türkiye 2016'dan beri +03:00, ama tarihe göre hesaplanır. */
function offsetAt(at) {
  const w = wallClock(at);
  return Date.UTC(w.y, w.m - 1, w.d, w.hh, w.mm, w.ss) - Math.floor(at.getTime() / 1000) * 1000;
}

const ymd = (utcMidnight) => new Date(utcMidnight).toISOString().slice(0, 10);

/** 'YYYY-MM-DD' gününün İstanbul gece yarısı (UTC Date). */
function istanbulMidnight(day) {
  const guess = Date.parse(`${day}T00:00:00Z`);
  return new Date(guess - offsetAt(new Date(guess)));
}

/**
 * Parametreleri doğrular. Geçersiz değerde RangeError fırlatır; gateway (K4-08) bunu 400'e çevirir.
 * @param {{weeks?: number|string, limit?: number|string}} [input]
 * @returns {{weeks: number, limit: number}}
 */
function normalizeParams(input = {}) {
  const out = {};
  for (const [name, rule] of Object.entries(PARAMS)) {
    const raw = input[name];
    const value = raw === undefined || raw === null || raw === '' ? rule.default : Number(raw);
    if (!Number.isInteger(value) || value < rule.min || value > rule.max) {
      throw new RangeError(`${name} ${rule.min}-${rule.max} arası bir tam sayı olmalı (gelen: ${raw})`);
    }
    out[name] = value;
  }
  return out;
}

/**
 * Son `weeks` haftanın penceresi. Son hafta `now`'ın içinde olduğu (yarım) haftadır.
 * @param {number} weeks 1-26
 * @param {Date} [now]
 * @returns {{start: Date, end: Date, startDay: string, endDay: string, weekStarts: string[]}}
 *   start ilk pazartesinin İstanbul gece yarısı, end son haftadan sonraki pazartesi (hariç);
 *   startDay/endDay aynı sınırların gün dizesi (daily_stats._id ile karşılaştırılır);
 *   weekStarts eskiden yeniye pazartesi tarihleri ('YYYY-MM-DD').
 */
function weekWindow(weeks, now = new Date()) {
  const at = new Date(now);
  if (Number.isNaN(at.getTime())) throw new RangeError('now geçerli bir tarih olmalı');
  const w = wallClock(at);
  const today = Date.UTC(w.y, w.m - 1, w.d);
  const sinceMonday = (new Date(today).getUTCDay() + 6) % 7; // pazartesi 0 ... pazar 6
  const lastMonday = today - sinceMonday * DAY_MS;
  const firstMonday = lastMonday - (weeks - 1) * 7 * DAY_MS;
  const weekStarts = Array.from({ length: weeks }, (_, i) => ymd(firstMonday + i * 7 * DAY_MS));
  const startDay = ymd(firstMonday);
  const endDay = ymd(lastMonday + 7 * DAY_MS);
  return { start: istanbulMidnight(startDay), end: istanbulMidnight(endDay), startDay, endDay, weekStarts };
}

/** `$dateTrunc` ile haftanın pazartesisi, `$dateToString` ile 'YYYY-MM-DD'. */
const weekStartOf = (dateExpr) => ({
  $dateToString: { format: '%Y-%m-%d', date: { $dateTrunc: { date: dateExpr, ...WEEK_TRUNC } }, timezone: TIME_ZONE },
});

module.exports = { TIME_ZONE, PARAMS, WEEK_TRUNC, normalizeParams, weekWindow, weekStartOf, istanbulMidnight };

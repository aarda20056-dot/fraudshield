// Kişi 1'in kalıp dosyası (services/ml-service/patterns/scam_patterns.json) ve ml-service'in
// tetikleyici bulma kuralının JavaScript karşılığı. Seed, ürettiği mesajlarda tetikleyicileri
// (analysis_results.triggers, matchedPatternIds, risk_events.meta.category) ml-service'in
// yapacağı gibi bulur; böylece kategoriler ve puanlar gerçek kalıplarla tutarlı olur.
//
// Kaynak: services/ml-service/app/classifier/normalize.py, patterns.py, rule_based.py
'use strict';

const { readFileSync } = require('node:fs');
const path = require('node:path');

const PATTERN_FILE = path.resolve(__dirname, '../../../services/ml-service/patterns/scam_patterns.json');
const FIELDS = ['code', 'categorySlug', 'type', 'pattern', 'weight', 'isActive'];

// normalize.py ile aynı: her karakter tek karaktere döner, uzunluk değişmez.
const MAP = {
  I: 'i', İ: 'i', ı: 'i', Ş: 's', ş: 's', Ğ: 'g', ğ: 'g', Ü: 'u', ü: 'u', Ö: 'o', ö: 'o',
  Ç: 'c', ç: 'c', Â: 'a', â: 'a', Î: 'i', î: 'i', Û: 'u', û: 'u',
};

function normalize(text) {
  let out = '';
  for (const ch of text) {
    const mapped = MAP[ch] ?? ch;
    const low = mapped.toLowerCase();
    out += low.length === 1 ? low : mapped;
  }
  return out;
}

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Dosyayı okur; alanlara dokunmadan döndürür (seed belgeleri aynen bu nesnelerdir). */
function readPatternFile(file = PATTERN_FILE) {
  const records = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(records)) throw new Error(`${file}: JSON dizisi bekleniyordu`);
  const codes = new Set();
  for (const record of records) {
    const missing = FIELDS.filter((field) => !(field in record));
    if (missing.length > 0) throw new Error(`${record.code ?? '?'}: eksik alan ${missing.join(', ')}`);
    if (codes.has(record.code)) throw new Error(`yinelenen code: ${record.code}`);
    codes.add(record.code);
  }
  return records;
}

/** patterns.py compile_pattern: keyword kelime sınırıyla, regex olduğu gibi. */
function compilePatterns(records) {
  return records
    .filter((record) => record.isActive)
    .map((record) => {
      const source = record.type === 'keyword'
        ? `(?<![\\p{L}\\p{N}_])${escapeRegex(normalize(record.pattern))}(?![\\p{L}\\p{N}_])`
        : record.pattern;
      return { ...record, regex: new RegExp(source, record.type === 'keyword' ? 'u' : '') };
    });
}

/**
 * rule_based.py find_triggers: normalize metinde arar, `term` orijinal metinden kesilir.
 * @returns {{term: string, category: string, weight: number, patternCode: string}[]}
 */
function findTriggers(compiled, text) {
  const norm = normalize(text);
  const triggers = [];
  for (const pattern of compiled) {
    const match = pattern.regex.exec(norm);
    if (match && match[0].length > 0) {
      triggers.push({
        term: text.slice(match.index, match.index + match[0].length),
        category: pattern.categorySlug,
        weight: pattern.weight,
        patternCode: pattern.code,
      });
    }
  }
  return triggers;
}

/** risk_events.meta.category ve complaints.category: en ağır tetikleyicinin kategorisi, yoksa 'other'. */
function topCategory(triggers, fallback = 'other') {
  let best = null;
  for (const trigger of triggers) if (!best || trigger.weight > best.weight) best = trigger;
  return best ? best.category : fallback;
}

module.exports = { PATTERN_FILE, normalize, readPatternFile, compilePatterns, findTriggers, topCategory };

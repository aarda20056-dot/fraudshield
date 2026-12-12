#!/usr/bin/env node
// Mongoose şemaları ↔ db/init/01-collections.js $jsonSchema fark betiği (K4-04).
//
//   npm run check:schema -w packages/db-models
//
// Her koleksiyon için alanları (gömülü alt alanlar ve dizi öğeleri dahil) karşılaştırır:
//  - alan bir tarafta var, diğerinde yok
//  - tip uyuşmuyor (string, number, date, bool, objectId, object, array)
//  - enum değerleri farklı
//  - zorunluluk: $jsonSchema'da zorunlu alan Mongoose'ta ne zorunlu ne varsayılanlı ne de zaman damgası
//  - null: Mongoose varsayılanı null ama $jsonSchema null kabul etmiyor (sunucu belgeyi reddeder)
// Fark yoksa 0 ile çıkar; fark varsa listeler ve 1 ile çıkar.
'use strict';

const { readInitScript } = require('./init-schema.js');
const { schemas, messageDiscriminators } = require('../src/models.js');

const MODEL_BY_COLLECTION = Object.fromEntries(
  Object.entries(schemas).map(([model, s]) => [s.get('collection'), model]),
);

// ---------- $jsonSchema → düz alan listesi ----------

function bsonTypes(node) {
  if (node?.bsonType === undefined) return { types: ['any'], nullable: true };
  const list = [node.bsonType].flat();
  return { types: list.filter((t) => t !== 'null'), nullable: list.includes('null') };
}

/** Alt yapısı tanımlı olmayan nesne (payload, details…): içi serbest, yaprak sayılır. */
const isOpenObject = (node) => bsonTypes(node).types.includes('object') && !node.properties;

function flattenJson(node, prefix, required, out) {
  const { types, nullable } = bsonTypes(node);
  if (prefix) {
    out.set(prefix, {
      types, nullable, required,
      enum: node.enum ? node.enum.filter((v) => v !== null).sort() : null,
      open: isOpenObject(node) || types.includes('any'),
    });
  }
  if (node.properties) {
    const req = new Set(node.required || []);
    for (const [key, child] of Object.entries(node.properties)) {
      flattenJson(child, prefix ? `${prefix}.${key}` : key, req.has(key), out);
    }
  }
  if (node.items) flattenJson(node.items, `${prefix}.$`, false, out);
  return out;
}

// ---------- Mongoose şeması → düz alan listesi ----------

const MONGOOSE_TYPES = {
  String: 'string', Number: 'number', Date: 'date', Boolean: 'bool', ObjectId: 'objectId',
  Mixed: 'any', Embedded: 'object', Map: 'object', Array: 'array',
};

function schemaTypeInfo(st, schema, path) {
  const timestamps = schema.get('timestamps');
  const tsPaths = [];
  for (const key of ['createdAt', 'updatedAt']) {
    const v = timestamps === true ? true : timestamps?.[key];
    if (v === true) tsPaths.push(key);
    else if (typeof v === 'string') tsPaths.push(v);
  }
  const isArray = st.$isMongooseArray || st.$isMongooseDocumentArray || st.instance === 'Array';
  const defaultValue = st.defaultValue;
  return {
    types: [isArray ? 'array' : (MONGOOSE_TYPES[st.instance] ?? st.instance)],
    required: Boolean(st.isRequired),
    hasDefault: isArray || defaultValue !== undefined || tsPaths.includes(path)
      || (path === '_id' && st.instance === 'ObjectId'),
    defaultNull: defaultValue === null,
    enum: st.enumValues?.length ? st.enumValues.filter((v) => v !== null).sort() : null,
  };
}

const OBJECT_FIELD = { types: ['object'], required: false, hasDefault: true, defaultNull: false, enum: null };

/** Dizi öğesinin tipi ('tags.$'); iç içe dizide bir kat daha ('confusionMatrix.$.$'). */
function addArrayItems(st, schema, p, out) {
  let caster = st.embeddedSchemaType ?? st.caster;
  let itemPath = `${p}.$`;
  while (caster) {
    out.set(itemPath, { ...schemaTypeInfo(caster, schema, ''), required: false, hasDefault: true });
    if (!caster.$isMongooseArray) return;
    caster = caster.embeddedSchemaType ?? caster.caster;
    itemPath = `${itemPath}.$`;
  }
}

function addPath(key, st, schema, prefix, out) {
  const p = prefix ? `${prefix}.${key}` : key;
  out.set(p, schemaTypeInfo(st, schema, key));
  if (st.$isMongooseDocumentArray) {
    out.set(`${p}.$`, OBJECT_FIELD);
    flattenMongoose(st.schema, `${p}.$`, out);
  } else if (st.schema) {
    flattenMongoose(st.schema, p, out); // tekil alt belge
  } else if (st.$isMongooseArray) {
    addArrayItems(st, schema, p, out);
  }
}

/** _id ve __v kendiliğinden gelir; yalnız elle tanımlı (String) kök _id karşılaştırılır. */
const isImplicit = (key, st, prefix) => key === '__v' || (key === '_id' && (prefix || st.instance === 'ObjectId'));

function flattenMongoose(schema, prefix, out) {
  for (const key of Object.keys(schema.nested || {})) {
    const p = prefix ? `${prefix}.${key}` : key;
    if (!out.has(p)) out.set(p, OBJECT_FIELD);
  }
  for (const [key, st] of Object.entries(schema.paths)) {
    if (!isImplicit(key, st, prefix)) addPath(key, st, schema, prefix, out);
  }
  return out;
}

function mongooseFields(modelName) {
  const out = flattenMongoose(schemas[modelName], '', new Map());
  if (modelName === 'Message') {
    for (const [, s] of Object.values(messageDiscriminators)) flattenMongoose(s, '', out);
  }
  return out;
}

// ---------- Karşılaştırma ----------

function underOpen(path, json) {
  const parts = path.split('.');
  for (let i = parts.length - 1; i > 0; i -= 1) {
    const parent = json.get(parts.slice(0, i).join('.'));
    if (parent?.open) return true;
  }
  return false;
}

function typeMatches(j, m) {
  const mType = m.types[0];
  if (mType === 'any') return j.open || j.types.includes('object') || j.types.includes('any');
  return j.types.includes(mType) || j.types.includes('any');
}

/** Tek alanın farkları (alan iki tarafta da var). */
function fieldDiffs(path, j, m) {
  const out = [];
  if (!typeMatches(j, m)) out.push(`${path}: tip farklı ($jsonSchema ${j.types.join('|')}, Mongoose ${m.types[0]})`);
  if (j.enum && JSON.stringify(j.enum) !== JSON.stringify(m.enum)) {
    out.push(`${path}: enum farklı ($jsonSchema [${j.enum}], Mongoose [${m.enum ?? '-'}])`);
  }
  if (j.required && !m.required && !m.hasDefault) {
    out.push(`${path}: $jsonSchema'da zorunlu, Mongoose'ta zorunlu da değil varsayılanı da yok`);
  }
  if (!j.required && m.required) out.push(`${path}: Mongoose'ta zorunlu, $jsonSchema'da değil`);
  if (m.defaultNull && !j.nullable) out.push(`${path}: Mongoose varsayılanı null, $jsonSchema null kabul etmiyor`);
  return out;
}

function compare(collection, json, mongo) {
  const diffs = [];
  for (const [path, j] of json) {
    if (underOpen(path, json)) continue;
    const m = mongo.get(path);
    if (m) diffs.push(...fieldDiffs(path, j, m));
    else diffs.push(`${path}: $jsonSchema'da var, Mongoose'ta yok`);
  }
  for (const path of mongo.keys()) {
    if (!json.has(path) && !underOpen(path, json)) diffs.push(`${path}: Mongoose'ta var, $jsonSchema'da yok`);
  }
  return diffs.map((d) => `${collection}.${d}`);
}

function run() {
  const { validators, collections } = readInitScript();
  const lines = [];
  let total = 0;
  const seen = new Set();
  for (const [collection, jsonSchema] of Object.entries(validators)) {
    seen.add(collection);
    const modelName = MODEL_BY_COLLECTION[collection];
    if (!modelName) { lines.push(`✗ ${collection}: modeli yok`); total += 1; continue; }
    const diffs = compare(collection, flattenJson(jsonSchema, '', false, new Map()), mongooseFields(modelName));
    total += diffs.length;
    lines.push(`${diffs.length ? '✗' : '✓'} ${collection.padEnd(24)} ${modelName}${diffs.length ? '' : ' (0 fark)'}`);
    for (const d of diffs) lines.push(`    - ${d}`);
  }
  for (const { name, options } of collections) {
    if (options.timeseries) {
      seen.add(name);
      lines.push(`· ${name.padEnd(24)} ${MODEL_BY_COLLECTION[name] ?? '?'} (time-series, sunucu doğrulayıcısı yok; denetim modelde)`);
    }
  }
  for (const collection of Object.keys(MODEL_BY_COLLECTION)) {
    if (!seen.has(collection)) { lines.push(`✗ ${collection}: init betiğinde yok`); total += 1; }
  }
  lines.push('', `koleksiyon: ${seen.size} · model: ${Object.keys(schemas).length} · fark: ${total}`);
  return { total, text: lines.join('\n') };
}

module.exports = { run, flattenJson, flattenMongoose, compare };

if (require.main === module) {
  const { total, text } = run();
  process.stdout.write(`${text}\n`);
  process.exitCode = total === 0 ? 0 : 1;
}

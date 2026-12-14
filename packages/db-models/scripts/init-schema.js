// db/init/01-collections.js'teki tanımları mongosh olmadan okur (K4-04); 02-indexes.js'in performans
// indeksleri de eklenir (K4-10), böylece testler üretimdeki indekslerle (benzersiz messageId, tek aktif model) koşar.
//
// Init betiği mongosh'ta çalışınca şemaları uygular; Node'dan require edilince (`db` yokken) yalnız
// SCHEMAS, TIMESERIES, INDEXES ve SERVICE_INDEXES'i dışa verir. Böylece:
//  - fark betiği (schema-diff.js) $jsonSchema'ları doğrudan betiğin kendisinden alır,
//  - testler aynı koleksiyon/doğrulayıcı/indeksleri geçici bir veritabanına sürücüyle kurar.
// Şemaların ikinci bir kopyası tutulmaz: tek kaynak yine 01-collections.js'tir.
'use strict';

const path = require('node:path');

const INIT_SCRIPT = path.resolve(__dirname, '../../../db/init/01-collections.js');
const INDEX_SCRIPT = path.resolve(__dirname, '../../../db/init/02-indexes.js');

/**
 * @returns {{validators: Record<string, object>, collections: Array<{name: string, options: object}>,
 *   indexes: Array<{collection: string, keys: object, options: object}>}}
 */
function readInitScript() {
  const { SCHEMAS, TIMESERIES, INDEXES, SERVICE_INDEXES } = require(INIT_SCRIPT);
  const { PERFORMANCE_INDEXES } = require(INDEX_SCRIPT);
  const validators = Object.fromEntries(Object.entries(SCHEMAS).map(([name, v]) => [name, v.$jsonSchema]));
  const collections = [
    ...Object.entries(SCHEMAS).map(([name, validator]) => ({
      name, options: { validator, validationLevel: 'strict', validationAction: 'error' },
    })),
    ...Object.entries(TIMESERIES).map(([name, timeseries]) => ({ name, options: { timeseries } })),
  ];
  const indexes = [INDEXES, SERVICE_INDEXES, PERFORMANCE_INDEXES].flatMap((group) => Object.entries(group)
    .flatMap(([collection, list]) => list.map(([keys, options]) => ({ collection, keys, options }))));
  return { validators, collections, indexes };
}

/**
 * Init betiğinin koleksiyon, doğrulayıcı ve indekslerini verilen boş (test) veritabanına kurar.
 * @param {import('mongodb').Db} db
 */
async function applyInitScript(db) {
  const { collections, indexes } = readInitScript();
  await Promise.all(collections.map(({ name, options }) => db.createCollection(name, options)));
  await Promise.all(indexes.map(({ collection, keys, options }) => db.collection(collection).createIndex(keys, options)));
}

module.exports = { readInitScript, applyInitScript, INIT_SCRIPT, INDEX_SCRIPT };

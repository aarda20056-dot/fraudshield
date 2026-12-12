// db/init/01-collections.js'i mongosh olmadan okur (K4-04).
//
// Init betiği mongosh için yazılmıştır (db, print, process.env, require). Burada aynı dosya Node'un vm
// modülünde, yaptığı çağrıları kaydeden sahte bir `db` ile çalıştırılır. Böylece:
//  - fark betiği (schema-diff.js) $jsonSchema'ları doğrudan betiğin kendisinden alır,
//  - testler aynı koleksiyon/doğrulayıcı/indeksleri geçici bir veritabanına sürücüyle kurar.
// Betik değişse bile ikinci bir kopya tutulmaz: tek kaynak yine 01-collections.js'tir.
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createRequire } = require('node:module');

const INIT_SCRIPT = path.resolve(__dirname, '../../../db/init/01-collections.js');

/**
 * @param {object} [options]
 * @param {string} [options.file] init betiğinin yolu
 * @param {string[]} [options.existing] "zaten var" sayılacak koleksiyonlar (collMod yolu)
 * @returns {{validators: Record<string, object>, collections: Array<{name: string, options: object}>,
 *   indexes: Array<{collection: string, keys: object, options: object}>, output: string[]}}
 */
function readInitScript({ file = INIT_SCRIPT, existing = [] } = {}) {
  const collections = [];
  const indexes = [];
  const validators = {};
  const output = [];
  const target = {
    getCollectionNames: () => [...existing],
    createCollection: (name, options = {}) => {
      collections.push({ name, options });
      if (options.validator?.$jsonSchema) validators[name] = options.validator.$jsonSchema;
    },
    runCommand: (cmd) => {
      if (cmd.collMod && cmd.validator?.$jsonSchema) validators[cmd.collMod] = cmd.validator.$jsonSchema;
      collections.push({ name: cmd.collMod, options: { validator: cmd.validator }, collMod: true });
      return { ok: 1 };
    },
    getCollection: (collection) => ({
      createIndex: (keys, options = {}) => { indexes.push({ collection, keys, options }); },
    }),
  };
  const sandbox = {
    db: { getSiblingDB: () => target },
    print: (...args) => output.push(args.join(' ')),
    process: { env: { ...process.env } },
    require: createRequire(file),
    __dirname: path.dirname(file),
    __filename: file,
    globalThis: {},
  };
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
  return { validators, collections, indexes, output };
}

/**
 * Init betiğinin koleksiyon, doğrulayıcı ve indekslerini verilen veritabanına kurar.
 * @param {import('mongodb').Db} db boş bir (test) veritabanı
 */
async function applyInitScript(db) {
  const { collections, indexes } = readInitScript();
  for (const { name, options } of collections) await db.createCollection(name, options);
  for (const { collection, keys, options } of indexes) await db.collection(collection).createIndex(keys, options);
}

module.exports = { readInitScript, applyInitScript, INIT_SCRIPT };

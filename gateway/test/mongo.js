// Test MongoDB: a fresh, uniquely named database per test file on the server
// in TEST_MONGO_URI (CI: the mongo:7.0 service of .github/workflows/ci.yml),
// with the collections, validators and indexes of db/init/01-collections.js
// (Kişi 4, K4-03), so that every document the gateway writes must pass them.
// Without TEST_MONGO_URI the Mongo variants of the tests are skipped.
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { MongoClient } from 'mongodb';

export const TEST_MONGO_URI = process.env.TEST_MONGO_URI || null;

const INIT_SCRIPT = fileURLToPath(new URL('../../db/init/01-collections.js', import.meta.url));

// 01-collections.js is a mongosh script. It runs here against a recording
// stand-in for mongosh's `db`; the recorded calls are then replayed with the
// Node driver on the test database.
function recordInitScript() {
  const calls = [];
  const target = {
    getCollectionNames: () => [],
    createCollection: (name, options) => calls.push({ kind: 'collection', name, options }),
    runCommand: () => {
      throw new Error('01-collections.js tried collMod on a fresh database');
    },
    getCollection: (name) => ({
      createIndex: (keys, options) => calls.push({ kind: 'index', name, keys, options }),
    }),
  };
  const context = vm.createContext({
    db: { getSiblingDB: () => target },
    process: { env: {} },
    print: () => {},
    // Since K4-04 the script reads its enums with
    // require(`${__dirname}/../../packages/db-models/enums.js`).
    require: createRequire(INIT_SCRIPT),
    __dirname: dirname(INIT_SCRIPT),
  });
  // The code run here is db/init/01-collections.js from this repository, in a
  // context that only offers the recording stand-in above; no outside input.
  vm.runInContext(readFileSync(INIT_SCRIPT, 'utf8'), context, { filename: INIT_SCRIPT }); // NOSONAR
  return calls;
}

/** Opens a new test database with Kişi 4's schema: { db, clear(), close() }. */
export async function openTestDatabase() {
  if (!TEST_MONGO_URI) throw new Error('TEST_MONGO_URI is not set');
  const client = new MongoClient(TEST_MONGO_URI, { serverSelectionTimeoutMS: 5_000 });
  await client.connect();
  const db = client.db(`fraudshield_test_${randomBytes(4).toString('hex')}`);
  // Collections (with their validators) first, then the indexes on them.
  const calls = recordInitScript();
  await Promise.all(
    calls.filter((call) => call.kind === 'collection').map((call) => db.createCollection(call.name, call.options)),
  );
  await Promise.all(
    calls
      .filter((call) => call.kind === 'index')
      .map((call) => db.collection(call.name).createIndex(call.keys, call.options ?? {})),
  );
  return {
    db,
    async clear() {
      await Promise.all(['users', 'sessions', 'devices', 'audit_logs', 'family_groups', 'complaints', 'notifications', 'messages'].map((name) => db.collection(name).deleteMany({})));
    },
    async close() {
      await db.dropDatabase();
      await client.close();
    },
  };
}

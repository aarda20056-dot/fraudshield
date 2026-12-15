import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkUrls, normalize } from '../src/checkUrls.js';

const config = { safeBrowsingMode: 'live', cacheMinutes: 30, apiKey: 'test-key' };
const clean = 'https://example.org/a';
const bad = 'https://example.net/b';

test('normalization preserves query, encodes IDN and respects private suffixes', () => {
  assert.deepEqual(normalize('ÖRNEK.com:80/a?q=2#top'), normalize('http://xn--rnek-4qa.com/a?q=2'));
  assert.equal(normalize('https://child.user.github.io').domain, 'user.github.io');
  assert.equal(normalize('ftp://example.com'), null);
});

test('one batch for misses, then clean cache and malicious blacklist with no second API request', async () => {
  const caches = new Map();
  let blocked;
  const db = { collection(name) {
    if (name === 'blacklisted_domains') return {
      findOne: async (q) => blocked?.domain === q.domain && blocked.urlHash === q.$or[1].urlHash && blocked.expiresAt > q.$or[1].expiresAt.$gt ? blocked : null,
      bulkWrite: async (ops) => {
        for (const { updateOne } of ops) blocked = { ...updateOne.filter, ...updateOne.update.$set };
      },
    };
    return {
      findOne: async (q) => caches.get(q.urlHash)?.expiresAt > q.expiresAt.$gt ? caches.get(q.urlHash) : null,
      bulkWrite: async (ops) => {
        for (const { updateOne } of ops) caches.set(updateOne.filter.urlHash, updateOne.update.$set);
      },
    };
  } };
  let calls = 0;
  const fetchImpl = async (_, init) => {
    calls++;
    assert.deepEqual(JSON.parse(init.body).threatInfo.threatEntries, [{ url: clean }, { url: bad }]);
    return Response.json({ matches: [{ threat: { url: bad }, cacheDuration: '120s' }] });
  };
  const options = { config, db, fetchImpl };
  const first = await checkUrls([clean, bad, bad], options);
  assert.deepEqual(first.map((x) => x.verdict), ['clean', 'malicious', 'malicious']);
  assert.deepEqual((await checkUrls([clean, bad], options)).map((x) => x.source), ['cache', 'blacklist']);
  assert.equal(calls, 1);
  assert.equal(caches.get(normalize(clean).urlHash).expiresAt - caches.get(normalize(clean).urlHash).checkedAt, 1_800_000);
});

for (const [name, response] of [
  ['no key', undefined], ['quota', () => new Response(null, { status: 429 })],
  ['network', () => { throw new Error('offline'); }], ['invalid body', () => Response.json({ error: true })],
]) {
  test(name + ' produces unknown', async () => {
    const [result] = await checkUrls([clean], { config: { ...config, apiKey: response && 'test' }, fetchImpl: response });
    assert.equal(result.verdict, 'unknown');
  });
}

test('database read and write failures preserve the live verdict and try both writes', async () => {
  const writes = [];
  const warnings = [];
  const db = { collection(name) {
    return {
      async findOne() { throw new Error('read failed'); },
      async bulkWrite() { writes.push(name); throw new Error('write failed'); },
    };
  } };
  const fetchImpl = async () => Response.json({ matches: [{ threat: { url: bad }, cacheDuration: '120s' }] });
  const results = await checkUrls([clean, bad, bad], { config, db, fetchImpl, log: { info() {}, warn: (fields) => warnings.push(fields) } });
  assert.deepEqual(results, [
    { url: clean, verdict: 'clean', source: 'safe_browsing' },
    { url: bad, verdict: 'malicious', source: 'safe_browsing' },
    { url: bad, verdict: 'malicious', source: 'safe_browsing' },
  ]);
  assert.deepEqual(writes, ['link_checks', 'blacklisted_domains']);
  assert.equal(warnings.length, 6);
});

test('each call to Google leaves one log line with counts only', async () => {
  const lines = [];
  const log = { info: (fields, msg) => lines.push(['info', msg, fields]), warn: (fields, msg) => lines.push(['warn', msg, fields]) };
  const outcomes = [
    () => Response.json({}), () => new Response(null, { status: 403 }), () => { throw new TypeError('offline'); },
  ];
  for (const fetchImpl of outcomes) await checkUrls([clean], { config, fetchImpl, log });
  assert.deepEqual(lines.map(([level, msg, fields]) => [level, msg, fields.httpStatus ?? fields.reason]), [
    ['info', 'safe browsing queried', 200],
    ['warn', 'safe browsing queried', 403],
    ['warn', 'safe browsing query failed', 'TypeError'],
  ]);
  assert.doesNotMatch(JSON.stringify(lines), /example\.org|test-key/);
});

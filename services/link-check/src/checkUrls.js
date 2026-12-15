import { createHash } from 'node:crypto';
import { getDomain } from 'tldts';
import { mockVerdict, parseAddress } from './mockVerdicts.js';

export function normalize(raw) {
  try {
    const url = parseAddress(raw);
    if (!url || !['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
    url.hostname = url.hostname.toLowerCase().replace(/\.$/, '');
    url.hash = '';
    return {
      url: url.href, domain: getDomain(url.hostname, { allowPrivateDomains: true }) ?? url.hostname,
      urlHash: createHash('sha256').update(url.href).digest('hex'),
    };
  } catch { return null; }
}

const unknown = { verdict: 'unknown', source: 'safe_browsing' };
const endpoint = 'https://safebrowsing.googleapis.com/v4/threatMatches:find';

async function lookup(urls, config, fetchImpl, log) {
  if (!config.apiKey) return new Map();
  const started = performance.now();
  try {
    const response = await fetchImpl(endpoint, {
      method: 'POST', signal: AbortSignal.timeout(3000), redirect: 'error',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': config.apiKey },
      body: JSON.stringify({
        client: { clientId: 'fraudshield', clientVersion: '0.1' },
        threatInfo: {
          threatTypes: ['MALWARE', 'SOCIAL_ENGINEERING', 'UNWANTED_SOFTWARE', 'POTENTIALLY_HARMFUL_APPLICATION'],
          platformTypes: ['ANY_PLATFORM'], threatEntryTypes: ['URL'], threatEntries: urls.map((url) => ({ url })),
        },
      }),
    });
    // One line per call to Google: no line means the answer came from MongoDB.
    // Only counts, never the URLs or the key.
    log?.[response.ok ? 'info' : 'warn'](
      { urlCount: urls.length, httpStatus: response.status, durationMs: Math.round(performance.now() - started) },
      'safe browsing queried',
    );
    if (!response.ok) { await response.body?.cancel(); return new Map(); }
    const body = await response.json();
    if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).some((key) => key !== 'matches')) return new Map();
    const results = new Map(urls.map((url) => [url, { verdict: 'clean', ttl: config.cacheMinutes * 60_000 }]));
    for (const match of body.matches ?? []) {
      const url = normalize(match.threat?.url)?.url;
      if (!results.has(url)) return new Map();
      const ttl = /^\d+(\.\d+)?s$/.test(match.cacheDuration) ? Number.parseFloat(match.cacheDuration) * 1000 : 0;
      results.set(url, { verdict: 'malicious', ttl: Math.min(ttl, results.get(url).verdict === 'malicious' ? results.get(url).ttl : Infinity) });
    }
    return results;
  } catch (error) {
    log?.warn({ reason: error.name }, 'safe browsing query failed');
    return new Map();
  }
}

async function readStored(db, collection, filter, log) {
  try {
    return await db?.collection(collection).findOne(filter);
  } catch {
    log?.warn({ collection }, 'link-check database read failed');
    return null;
  }
}

async function storedVerdict(item, db, mode, now, log) {
  const blocked = await readStored(db, 'blacklisted_domains', {
    domain: item.domain, isActive: true,
    $or: [{ source: 'seed' }, { source: 'safe_browsing', expiresAt: { $gt: now }, urlHash: item.urlHash }],
  }, log);
  if (blocked) return { verdict: 'malicious', source: 'blacklist' };
  if (mode === 'mock') return mockVerdict(item.url);
  const hit = await readStored(db, 'link_checks', { urlHash: item.urlHash, expiresAt: { $gt: now } }, log);
  return hit && { verdict: hit.verdict, source: 'cache' };
}

async function writeStored(db, collection, operations, log) {
  if (!operations.length) return;
  try {
    await db.collection(collection).bulkWrite(operations);
  } catch {
    log?.warn({ collection }, 'link-check database write failed');
  }
}

async function saveAnswers(db, items, answers, now, log) {
  if (!db) return;
  const cache = [];
  const blacklist = [];
  for (const item of items) {
    const answer = answers.get(item.url);
    if (!answer || answer.ttl <= 0) continue;
    const expiresAt = new Date(now.getTime() + answer.ttl);
    const source = 'safe_browsing';
    cache.push({ updateOne: {
      filter: { urlHash: item.urlHash }, upsert: true,
      update: { $set: { ...item, expiresAt, checkedAt: now, verdict: answer.verdict, source } },
    } });
    if (answer.verdict === 'malicious' && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(item.domain)) {
      blacklist.push({ updateOne: {
        filter: { domain: item.domain, source }, upsert: true,
        update: {
          $set: { isActive: true, urlHash: item.urlHash, expiresAt, note: 'Google Safe Browsing URL match' },
          $setOnInsert: { addedAt: now },
        },
      } });
    }
  }
  await writeStored(db, 'link_checks', cache, log);
  await writeStored(db, 'blacklisted_domains', blacklist, log);
}

export async function checkUrls(rawUrls, { config, db, fetchImpl = fetch, log }) {
  const items = rawUrls.map(normalize);
  const unique = [...new Map(items.filter(Boolean).map((item) => [item.url, item])).values()];
  const now = new Date();
  const results = new Map(await Promise.all(unique.map(async (item) =>
    [item.url, await storedVerdict(item, db, config.safeBrowsingMode, now, log)]
  )));
  const misses = unique.filter((item) => !results.get(item.url));
  if (misses.length) {
    const answers = await lookup(misses.map((item) => item.url), config, fetchImpl, log);
    await saveAnswers(db, misses, answers, now, log);
    for (const [url, answer] of answers) results.set(url, { verdict: answer.verdict, source: 'safe_browsing' });
  }
  return rawUrls.map((url, i) => ({ ...(results.get(items[i]?.url) ?? unknown), url }));
}

import { createHash } from 'node:crypto';
import { getDomain } from 'tldts';
import { mockVerdict } from './mockVerdicts.js';

export function normalize(raw) {
  try {
    const url = new URL(raw.includes('://') ? raw : 'http://' + raw);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return null;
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

async function lookup(urls, config, fetchImpl) {
  if (!config.apiKey) return new Map();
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
  } catch { return new Map(); }
}

export async function checkUrls(rawUrls, { config, db, fetchImpl = fetch }) {
  const items = rawUrls.map(normalize);
  const unique = [...new Map(items.filter(Boolean).map((item) => [item.url, item])).values()];
  const results = new Map();
  const now = new Date();
  const blacklist = db?.collection('blacklisted_domains');
  const cache = db?.collection('link_checks');
  const misses = [];
  for (const item of unique) {
    const blocked = await blacklist?.findOne({
      domain: item.domain, isActive: true,
      $or: [{ source: 'seed' }, { source: 'safe_browsing', expiresAt: { $gt: now }, urlHash: item.urlHash }],
    });
    if (blocked) { results.set(item.url, { verdict: 'malicious', source: 'blacklist' }); continue; }
    if (config.safeBrowsingMode === 'mock') {
      results.set(item.url, mockVerdict(item.url));
      continue;
    }
    const hit = await cache?.findOne({ urlHash: item.urlHash, expiresAt: { $gt: now } });
    if (hit) results.set(item.url, { verdict: hit.verdict, source: 'cache' });
    else misses.push(item);
  }
  if (misses.length) {
    const answers = await lookup(misses.map((item) => item.url), config, fetchImpl);
    for (const item of misses) {
      const answer = answers.get(item.url);
      if (!answer) continue;
      const { verdict, ttl } = answer;
      results.set(item.url, { verdict, source: 'safe_browsing' });
      if (!(ttl > 0)) continue;
      const expiresAt = new Date(now.getTime() + ttl);
      await cache?.updateOne({ urlHash: item.urlHash }, { $set: { ...item, expiresAt, checkedAt: now, verdict, source: 'safe_browsing' } }, { upsert: true });
      if (verdict === 'malicious' && /^[a-z0-9.-]+\.[a-z]{2,}$/.test(item.domain)) {
        await blacklist?.updateOne({ domain: item.domain, source: 'safe_browsing' }, { $set: {
          domain: item.domain, source: 'safe_browsing', isActive: true, urlHash: item.urlHash,
          expiresAt, note: 'Google Safe Browsing URL match',
        }, $setOnInsert: { addedAt: now } }, { upsert: true });
      }
    }
  }
  return rawUrls.map((url, i) => ({ ...(results.get(items[i]?.url) ?? unknown), url }));
}

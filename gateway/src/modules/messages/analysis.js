import { LinkifyIt } from 'linkify-it';
import { ObjectId } from 'mongodb';
import { computeRiskLevel } from '../../lib/classifierCatalog.js';
import { writeAuditLog } from '../../lib/audit.js';
import { serviceUnavailable } from '../../lib/errors.js';
import { inspectUrl, undisguise } from './linkRules.js';

// Endings accepted when the address has no scheme, no "www." and no path ("ptt-kargo.xyz").
// Other two-letter endings are skipped there: in "geldim.Ne zaman" or "bitti.Ve" the space is only forgotten.
const BARE_TLDS = [
  'com', 'net', 'org', 'info', 'biz', 'gov', 'edu', 'tr', 'example', 'test',
  'app', 'bet', 'buzz', 'click', 'club', 'gift', 'icu', 'life', 'link', 'live', 'online', 'shop', 'site', 'store',
  'top', 'vip', 'win', 'xyz', 'cf', 'ga', 'gq', 'ml', 'tk',
];
const linkify = new LinkifyIt({ fuzzyLink: true }).tlds(BARE_TLDS, true);

// "http://site.com/odeme'den": the suffix after the apostrophe is Turkish grammar, not part of the address.
// A suffix always has a vowel, so "/McDonald's" stays whole.
const TURKISH_SUFFIX = /['’](?=\p{L}*[aeıioöuüAEIİOÖUÜ])\p{L}{1,6}$/u;

function isAddress({ schema, raw }) {
  if (schema) return /^https?:$/i.test(schema);
  if (/^www\./i.test(raw) || raw.includes('/')) return true;
  return BARE_TLDS.includes(raw.replace(/:\d+$/, '').split('.').pop().toLowerCase());
}

// "http://bank.example@scam.example": the browser opens scam.example, but linkify stops before the "@".
const USER_PART = /^https?:\/\/[^\s/?#@]+@/i;

function wholeUrl({ url, index }, text) {
  const start = text.slice(index).match(USER_PART)?.[0];
  if (!start) return url;
  const rest = text.slice(index + start.length);
  const target = linkify.matchAtStart('https://' + rest);
  return target ? start + target.url.slice('https://'.length) : url;
}

function findUrls(text) {
  return [...new Set((linkify.match(text) ?? []).filter(isAddress)
    .map((match) => wholeUrl(match, text).replace(TURKISH_SUFFIX, '')))];
}

/** First 10 distinct http(s) addresses in the text; an address written without a scheme gets "http://". */
export function extractUrls(text) {
  return findUrls(undisguise(text)).slice(0, 10);
}

/** What the address rules say about each URL, in the same order; null when nothing is wrong. */
export function inspectUrls(text, urls) {
  const plain = new Set(findUrls(text));
  return urls.map((url) => inspectUrl(url, { disguised: !plain.has(url) }));
}

export function categoryFor(triggers) {
  const strongest = triggers.reduce((best, trigger) =>
    !best || trigger.weight > best.weight ? trigger : best, null);
  return strongest?.category ?? 'other';
}

export function combineRisk(prediction, links, thresholds, findings = []) {
  const has = (level) => findings.some((finding) => finding?.level === level);
  const malicious = links.some((link) => link.verdict === 'malicious');
  let floor = 0;
  if (has('medium')) floor = thresholds.medium;
  if (malicious || has('high')) floor = thresholds.high;
  const riskScore = Math.max(prediction.riskScore, floor);
  return {
    label: prediction.label,
    modelVersion: prediction.modelVersion,
    riskScore,
    riskLevel: computeRiskLevel(riskScore, thresholds),
  };
}

function recommendationsFor({ label, riskLevel }, reported) {
  const tips = [];
  if (riskLevel === 'high' || label === 'fraud') {
    tips.push('Bağlantıları açmayın. Şifre veya doğrulama kodu paylaşmayın.');
  } else if (riskLevel === 'medium') {
    tips.push('Göndereni bildiğiniz bir iletişim kanalından doğrulayın.');
  } else if (label === 'advertisement') {
    tips.push('Kampanyayı firmanın resmi sitesinden doğrulayın.');
  } else {
    tips.push('Kişisel bilgi paylaşmadan önce göndereni doğrulayın.');
  }
  if (reported) tips.push('Bu gönderen daha önce ihbar edilmiş.');
  return tips;
}

function channelFields(channel, sender) {
  if (!sender) return {};
  if (channel === 'email') {
    const domain = sender.split('@')[1];
    return domain ? { senderDomain: domain.toLowerCase() } : {};
  }
  const number = sender.replace(/\s/g, '');
  const fields = {};
  if (channel === 'sms') fields.senderKind = /^\+?\d{7,15}$/.test(number) ? 'phone' : 'alphanumeric';
  if (/^\+90\d{10}$/.test(number)) fields.countryCode = 'TR';
  return fields;
}

export function createAnalyzer({ classifier, catalog, linkCheck, notify, db, store, recordAnalysisStats }) {
  return async function analyze(req) {
    const { text, channel, sender: rawSender } = req.validated.body;
    const sender = rawSender?.trim() || null;
    const messageId = new ObjectId();
    const id = messageId.toHexString();
    const userId = new ObjectId(req.user.id);
    const steps = [];
    async function step(name, operation) {
      const start = performance.now();
      const result = await operation();
      steps.push({ name, durationMs: Math.round(performance.now() - start) });
      return result;
    }

    const prediction = await step('classify', () =>
      classifier.classifyMessage({ messageId: id, text, sender: sender ?? '', channel, requestId: req.id }));
    if (!db) throw serviceUnavailable();
    const urls = extractUrls(text);
    const findings = inspectUrls(text, urls);
    const links = urls.length ? await step('link_check', async () =>
      (await linkCheck.check(urls, { requestId: req.id, log: req.log })).map((link, index) =>
        (findings[index] ? { ...link, warning: findings[index].warning } : link))) : [];
    const reported = sender && await step('reported_number', () =>
      db.collection('reported_numbers').findOne({ number: sender }, { projection: { _id: 1 } }));
    const analysis = combineRisk(prediction, links, await catalog.thresholds(), findings);
    const { label, riskScore, riskLevel } = analysis;
    const { triggers, probabilities, matchedPatternIds } = prediction;
    const recommendations = recommendationsFor(analysis, reported);
    const createdAt = new Date();
    const messages = db.collection('messages');
    const results = db.collection('analysis_results');
    await step('persist', async () => {
      await messages.insertOne({
        _id: messageId, userId, text, channel, sender, ...channelFields(channel, sender), analysis, links, createdAt,
      });
      try {
        await results.insertOne({
          messageId, userId, ...analysis, triggers, probabilities, matchedPatternIds, recommendations,
          familyNotified: false, steps: [...steps], createdAt,
        });
      } catch (error) {
        await messages.deleteOne({ _id: messageId, userId });
        throw error;
      }
      if (recordAnalysisStats) {
        try {
          await recordAnalysisStats({ label, riskScore, riskLevel, channel, category: categoryFor(triggers), at: createdAt });
        } catch (error) {
          req.log.error({ err: error, messageId: id }, 'analysis statistics could not be recorded');
        }
      } else {
        req.log.warn('recordAnalysisStats unavailable');
      }
      await writeAuditLog({ store, log: req.log }, {
        action: 'messages.analyze', actorId: req.user.id, actorRole: req.user.role,
        resource: { type: 'message', id }, req, at: createdAt,
      });
    });
    const familyNotified = riskLevel === 'high' && await step('notify', () =>
      notify(req.user.id, { messageId: id, label, riskScore, riskLevel }, req));
    await results.updateOne({ messageId, userId }, { $set: { steps, familyNotified } });
    return { id, ...analysis, triggers, links, recommendations, familyNotified, steps, createdAt };
  };
}

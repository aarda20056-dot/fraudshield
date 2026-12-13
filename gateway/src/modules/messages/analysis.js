import { LinkifyIt } from 'linkify-it';
import { ObjectId } from 'mongodb';
import { computeRiskLevel } from '../../lib/classifierCatalog.js';
import { writeAuditLog } from '../../lib/audit.js';
import { serviceUnavailable } from '../../lib/errors.js';

const linkify = new LinkifyIt().tlds(['tr', 'example', 'test'], true);

export function extractUrls(text) {
  const matches = linkify.match(text) ?? [];
  const urls = matches.filter(({ url }) => /^https?:\/\//i.test(url)).map(({ url }) => url);
  return [...new Set(urls)].slice(0, 10);
}

export function categoryFor(triggers) {
  const strongest = triggers.reduce((best, trigger) =>
    !best || trigger.weight > best.weight ? trigger : best, null);
  return strongest?.category ?? 'other';
}

export function combineRisk(prediction, links, thresholds) {
  const malicious = links.some((link) => link.verdict === 'malicious');
  const riskScore = malicious ? Math.max(prediction.riskScore, thresholds.high) : prediction.riskScore;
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
    const links = urls.length ? await step('link_check', () =>
      linkCheck.check(urls, { requestId: req.id, log: req.log })) : [];
    const reported = sender && await step('reported_number', () =>
      db.collection('reported_numbers').findOne({ number: sender }, { projection: { _id: 1 } }));
    const analysis = combineRisk(prediction, links, await catalog.thresholds());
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

// Hacim verisi (K4-05, #41 madde 2). Bellekte, ilişkileri tutarlı biçimde üretilir; seed.js
// 5.000'lik partilerle yazar. Rastgelelik yalnız faker'dan gelir (faker.seed(42)), tarihler
// koşu anına göredir: demo veritabanında son 180 gün her zaman dolu olur.
'use strict';

const { createHash } = require('node:crypto');
const { ObjectId } = require('mongodb');
const { deriveSenderFields, istanbulDay } = require('@fraudshield/db-models');
const { findTriggers, topCategory } = require('./patterns.js');
const { CLEAN_DOMAINS, UNLISTED_BAD_DOMAINS, BANKS, SHOPS, messageText, registrableDomain } = require('./texts.js');

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const DAYS = 180;
const APP_URL = 'http://localhost:5173'; // FRONTEND_BASE_URL'in yerel değeri (şablon değişkeni appUrl)

const FULL = { users: 200, groups: 60, messages: 50_000, complaints: 1_500, feedback: 1_000, fraudNumbers: 300 };
const SMALL = { users: 20, groups: 6, messages: 5_000, complaints: 150, feedback: 100, fraudNumbers: 30 };

const sha256 = (text) => createHash('sha256').update(text).digest('hex');

/** Zamana göre sıralanan, tekrar etmeyen ObjectId: 8 hex saniye + 2 hex koleksiyon + 14 hex sıra. */
function idFactory(tag) {
  let seq = 0;
  return (date) => {
    seq += 1;
    const seconds = Math.floor(date.getTime() / 1000).toString(16).padStart(8, '0');
    return new ObjectId(seconds + tag + seq.toString(16).padStart(14, '0'));
  };
}

/** Tam sayıları oranlara göre dağıtır, toplam n'ye eşit olur; sonra karıştırır. */
function exactMix(f, n, shares) {
  const out = [];
  const entries = Object.entries(shares);
  let given = 0;
  entries.forEach(([value, share], i) => {
    const count = i === entries.length - 1 ? n - given : Math.round(n * share);
    given += count;
    for (let k = 0; k < count; k += 1) out.push(value);
  });
  return f.helpers.shuffle(out);
}

const between = (f, from, to) => new Date(f.number.int({ min: from.getTime(), max: Math.max(from.getTime(), to.getTime()) }));
const ddmmyyyy = (date) => {
  const { day } = istanbulDay(date);
  const [y, m, d] = day.split('-');
  return `${d}.${m}.${y}`;
};
const render = (text, vars) => (text === null || text === undefined ? null : text.replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key) => String(vars[key] ?? '')));

function riskLevelOf(score, thresholds) {
  if (score >= thresholds.high) return 'high';
  if (score >= thresholds.medium) return 'medium';
  return 'low';
}

/** Model olasılıkları: etiketin olasılığı en yüksek, toplam 1 (iki basamak). */
function probabilitiesFor(f, label) {
  const top = f.number.float({ min: 0.55, max: 0.97, fractionDigits: 2 });
  const rest = Math.round((1 - top) * 100);
  const a = f.number.int({ min: 0, max: rest });
  const others = ['normal', 'advertisement', 'fraud'].filter((l) => l !== label);
  return { [label]: top, [others[0]]: a / 100, [others[1]]: (rest - a) / 100 };
}

/**
 * @param {object} ctx
 * @param {import('@faker-js/faker').Faker} ctx.faker
 * @param {Date} ctx.now
 * @param {boolean} ctx.small
 * @param {{medium: number, high: number}} ctx.thresholds settings'teki eşikler
 * @param {object[]} ctx.compiledPatterns lib/patterns.js compilePatterns()
 * @param {Map<string, ObjectId>} ctx.patternIds code → scam_patterns._id
 * @param {{protected: object, guardian: object, admin: object}} ctx.demo demo kullanıcı belgeleri
 * @param {string} ctx.passwordHash faker kullanıcılarının ortak bcrypt özeti
 * @param {object[]} ctx.templates notification_templates belgeleri
 * @param {string[]} ctx.blacklist seed kara listesindeki alan adları (eTLD+1)
 * @param {string} ctx.modelVersion
 */
function generateVolume(ctx) {
  const f = ctx.faker;
  const size = ctx.small ? SMALL : FULL;
  const now = ctx.now;
  const nowMs = now.getTime();
  const windowStart = new Date(istanbulDay(now).dayStart.getTime() - (DAYS - 1) * DAY);
  const id = {
    user: idFactory('a1'), device: idFactory('a2'), session: idFactory('a3'), group: idFactory('a4'),
    message: idFactory('b1'), analysis: idFactory('b2'), linkCheck: idFactory('b3'), complaint: idFactory('c1'),
    institution: idFactory('c2'), reported: idFactory('c3'), notification: idFactory('d1'), feedback: idFactory('d2'),
    audit: idFactory('d3'),
  };
  const out = {
    users: [], devices: [], sessions: [], family_groups: [], messages: [], analysis_results: [], link_checks: [],
    complaints: [], institution_complaints: [], reported_numbers: [], notifications: [], user_feedback: [],
    audit_logs: [], daily_stats: [], risk_events: [],
  };
  const templates = new Map(ctx.templates.map((t) => [`${t.eventType}:${t.channel}`, t]));
  const docIp = () => `198.51.100.${f.number.int({ min: 1, max: 254 })}`; // RFC 5737 belge aralığı
  const audit = (at, action, actor, resource, details = {}) => out.audit_logs.push({
    _id: id.audit(at), actorId: actor ? actor._id : null, actorRole: actor ? actor.role : null, action,
    resource, details, requestId: f.string.uuid(), ip: docIp(), at,
  });

  // ---------- users (demo hesapları dahil toplam size.users) ----------
  const demoUsers = [ctx.demo.protected, ctx.demo.guardian, ctx.demo.admin];
  const usedEmails = new Set(demoUsers.map((u) => u.email));
  for (let i = 0; out.users.length + demoUsers.length < size.users; i += 1) {
    const sex = f.person.sexType();
    const first = f.person.firstName(sex);
    const last = f.person.lastName();
    let email = f.internet.email({ firstName: first, lastName: last, provider: 'example.com' }).toLowerCase();
    email = email.normalize('NFKD').replace(/[^\x20-\x7e]/g, '');
    while (usedEmails.has(email)) email = email.replace('@', `${f.number.int({ min: 1, max: 99 })}@`);
    usedEmails.add(email);
    const createdAt = between(f, new Date(windowStart.getTime() - 20 * DAY), windowStart);
    out.users.push({
      _id: id.user(createdAt), email, passwordHash: ctx.passwordHash, fullName: `${first} ${last}`,
      role: i === 0 ? 'admin' : 'user',
      preferences: {
        notifications: { email: f.datatype.boolean({ probability: 0.85 }), inApp: f.datatype.boolean({ probability: 0.95 }) },
        shareMessageText: f.datatype.boolean({ probability: 0.3 }),
      },
      lastLoginAt: null, createdAt, updatedAt: createdAt,
    });
  }
  const allUsers = [...demoUsers, ...out.users];
  const userById = new Map(allUsers.map((u) => [u._id.toHexString(), u]));
  const admins = allUsers.filter((u) => u.role === 'admin');
  const plainUsers = out.users.filter((u) => u.role === 'user');

  // ---------- devices, sessions, giriş denetim izi ----------
  for (const user of allUsers) {
    const count = f.number.int({ min: 1, max: 3 });
    const keys = new Set(); // {userId, deviceKey} benzersiz
    for (let k = 0; k < count; k += 1) {
      const createdAt = between(f, user.createdAt, now);
      const lastSeenAt = between(f, createdAt, now);
      const userAgent = f.internet.userAgent();
      const deviceKey = f.datatype.boolean() ? `ua-sha256:${sha256(userAgent)}` : f.string.uuid();
      if (keys.has(deviceKey)) continue;
      keys.add(deviceKey);
      const device = { _id: id.device(createdAt), userId: user._id, deviceKey, userAgent, lastSeenAt, createdAt };
      out.devices.push(device);
      if (!user.lastLoginAt || lastSeenAt > user.lastLoginAt) user.lastLoginAt = lastSeenAt;
      for (const at of [createdAt, lastSeenAt]) {
        audit(at, 'auth.login.success', user, { type: 'users', id: user._id.toHexString() }, { deviceId: device._id.toHexString() });
      }
      if (nowMs - lastSeenAt.getTime() < 7 * DAY) {
        out.sessions.push({
          _id: id.session(lastSeenAt), userId: user._id, deviceId: device._id,
          refreshTokenHash: sha256(f.string.alphanumeric(48)), expiresAt: new Date(lastSeenAt.getTime() + 7 * DAY), createdAt: lastSeenAt,
        });
      }
    }
    if (f.datatype.boolean({ probability: 0.2 })) {
      // Yanlış parola: actor yok (kimlik doğrulanmadı), e-posta details'e yazılmaz.
      const at = between(f, user.createdAt, now);
      out.audit_logs.push({
        _id: id.audit(at), actorId: null, actorRole: null, action: 'auth.login.failure',
        resource: { type: 'users', id: null }, details: { reason: 'INVALID_CREDENTIALS' },
        requestId: f.string.uuid(), ip: docIp(), at,
      });
    }
  }

  // ---------- family_groups: kurucu protected, davetliler guardian ----------
  const owners = f.helpers.arrayElements(plainUsers, size.groups);
  const ownerIds = new Set(owners.map((u) => u._id.toHexString()));
  const guardianPool = plainUsers.filter((u) => !ownerIds.has(u._id.toHexString()));
  const groupOfOwner = new Map();
  for (const owner of owners) {
    const createdAt = between(f, new Date(Math.max(owner.createdAt.getTime(), windowStart.getTime()) + 10 * DAY), new Date(nowMs - 20 * DAY));
    const members = [{ userId: owner._id, role: 'protected', joinedAt: createdAt }];
    const invites = [];
    for (const guardian of f.helpers.arrayElements(guardianPool, f.number.int({ min: 1, max: 3 }))) {
      const invitedAt = between(f, createdAt, new Date(createdAt.getTime() + 2 * DAY));
      const joinedAt = between(f, invitedAt, new Date(invitedAt.getTime() + 3 * DAY));
      members.push({ userId: guardian._id, role: 'guardian', joinedAt });
      invites.push({ email: guardian.email, token: f.string.hexadecimal({ length: 64, casing: 'lower', prefix: '' }), role: 'guardian', expiresAt: new Date(invitedAt.getTime() + 7 * DAY), acceptedAt: joinedAt });
    }
    // Bekleyen davet: hesabı olmayan biri ya da henüz kabul etmemiş bir kullanıcı.
    if (f.datatype.boolean({ probability: 0.5 })) {
      const invitedAt = between(f, new Date(nowMs - 10 * DAY), now);
      const existing = f.datatype.boolean({ probability: 0.4 }) ? f.helpers.arrayElement(guardianPool) : null;
      const email = existing && !members.some((m) => m.userId.equals(existing._id))
        ? existing.email
        : `davetli.${f.string.alphanumeric({ length: 8, casing: 'lower' })}@example.com`;
      invites.push({ email, token: f.string.hexadecimal({ length: 64, casing: 'lower', prefix: '' }), role: 'guardian', expiresAt: new Date(invitedAt.getTime() + 7 * DAY), acceptedAt: null });
    }
    const updatedAt = new Date(Math.max(...members.map((m) => m.joinedAt.getTime()), ...invites.map((v) => v.expiresAt.getTime() - 7 * DAY)));
    const group = { _id: id.group(createdAt), name: `${owner.fullName.split(' ').at(-1)} Ailesi`, ownerId: owner._id, members, invites, createdAt, updatedAt };
    out.family_groups.push(group);
    groupOfOwner.set(owner._id.toHexString(), group);
  }

  // ---------- messages + analysis_results + istatistikler ----------
  const fraudNumbers = Array.from({ length: size.fraudNumbers }, (_, i) => `+90555000${String(1000 + i * 7).padStart(4, '0')}`);
  // Birkaç numara çok ihbar edilsin (top-reported-numbers grafiği boş kalmasın): ağırlıklı seçim.
  const fraudNumberWeights = fraudNumbers.map((value, i) => ({ value, weight: i < 10 ? 20 : 1 }));
  const senders = Array.from({ length: 40 }, () => `+90555${f.string.numeric(7)}`);
  const channels = exactMix(f, size.messages, { sms: 0.7, whatsapp: 0.2, email: 0.1 });
  const labels = exactMix(f, size.messages, { normal: 0.6, advertisement: 0.25, fraud: 0.15 });
  const owners_ = allUsers.filter((u) => u.role === 'user');
  const ownerWeights = owners_.map((u) => ({ value: u, weight: u === ctx.demo.guardian ? 1 : f.number.int({ min: 1, max: 6 }) }));
  const linkCache = new Map(); // url → link_checks belgesi
  const daily = new Map();
  const highByUser = new Map();
  const fraudMessagesWithPhone = [];

  for (let i = 0; i < size.messages; i += 1) {
    const channel = channels[i];
    const label = labels[i];
    const user = f.helpers.weightedArrayElement(ownerWeights);
    const from = new Date(Math.max(user.createdAt.getTime(), windowStart.getTime()));
    // Gündüz saatleri daha yoğun.
    let createdAt = between(f, from, now);
    const hour = Number(istanbulDay(createdAt).hour);
    if ((hour < 7 || hour > 23) && f.datatype.boolean({ probability: 0.6 })) createdAt = new Date(Math.min(nowMs, createdAt.getTime() + 9 * HOUR));

    const generated = messageText(f, label, channel);
    const { linkKind } = generated;
    let { text } = generated;
    const links = [];
    if (linkKind) {
      let url;
      let verdict = 'clean';
      let source;
      if (linkKind === 'bad') {
        const listed = f.datatype.boolean({ probability: 0.6 });
        const base = listed ? f.helpers.arrayElement(ctx.blacklist) : f.helpers.arrayElement(UNLISTED_BAD_DOMAINS);
        const host = f.datatype.boolean({ probability: 0.3 }) ? `${f.helpers.arrayElement(['giris', 'm', 'secure', 'www'])}.${base}` : base;
        url = `${f.helpers.arrayElement(['http', 'https'])}://${host}/${f.helpers.arrayElement(['dogrula', 'giris', 'odeme', 'form', 'takip'])}`;
        if (listed) { verdict = 'malicious'; source = 'blacklist'; }
        else if (f.datatype.boolean({ probability: 0.75 })) { verdict = 'malicious'; source = 'safe_browsing'; }
        else { verdict = 'unknown'; source = null; }
      } else if (linkKind === 'ip') {
        url = `http://203.0.113.${f.number.int({ min: 1, max: 254 })}/giris`;
        if (f.datatype.boolean({ probability: 0.7 })) { verdict = 'malicious'; source = 'safe_browsing'; } else { verdict = 'unknown'; source = null; }
      } else {
        url = `https://${f.helpers.arrayElement(CLEAN_DOMAINS)}/${f.helpers.arrayElement(['kampanya', 'duyuru', 'takip', 'urun'])}`;
        source = f.datatype.boolean({ probability: 0.7 }) ? 'cache' : 'safe_browsing';
      }
      text = text.replace('{url}', url);
      links.push({ url, verdict, source });
      // Önbellek: link-check'in safe_browsing'e sorduğu URL'ler (unknown önbelleğe yazılmaz).
      if (source === 'safe_browsing' || source === 'cache') {
        const host = new URL(url).hostname;
        const prev = linkCache.get(url);
        if (!prev || prev.checkedAt < createdAt) {
          linkCache.set(url, {
            urlHash: sha256(url), url, domain: host, verdict, source: 'safe_browsing',
            rawResponse: verdict === 'malicious'
              ? { matches: [{ threatType: 'SOCIAL_ENGINEERING', platformType: 'ANY_PLATFORM', threat: { url }, cacheDuration: '300s' }] }
              : {},
            checkedAt: createdAt,
          });
        }
      }
    }

    let sender;
    if (f.datatype.boolean({ probability: 0.01 })) sender = null; // gönderensiz mesaj (#110)
    else if (channel === 'email') {
      if (label === 'fraud') sender = `${f.helpers.arrayElement(['guvenlik', 'bildirim', 'destek'])}@${links[0] ? registrableDomain(new URL(links[0].url).hostname).replace(/^\d.*/, 'odeme-onay.test') : 'musteri-destek.test'}`;
      else if (label === 'advertisement') sender = `kampanya@${f.helpers.arrayElement(CLEAN_DOMAINS)}`;
      else sender = `${f.helpers.arrayElement(['bilgi', 'duyuru', 'iletisim'])}@${f.helpers.arrayElement(CLEAN_DOMAINS)}`;
    } else if (label === 'fraud') {
      sender = channel === 'sms' && f.datatype.boolean({ probability: 0.2 }) ? f.helpers.arrayElement(BANKS) : f.helpers.weightedArrayElement(fraudNumberWeights);
    } else if (label === 'advertisement') {
      sender = channel === 'sms' ? f.helpers.arrayElement(SHOPS) : f.helpers.arrayElement(senders);
    } else {
      sender = f.helpers.arrayElement(senders);
    }

    const triggers = findTriggers(ctx.compiledPatterns, text);
    const probabilities = probabilitiesFor(f, label);
    const totalWeight = triggers.reduce((sum, t) => sum + t.weight, 0);
    let riskScore = Math.min(100, Math.round(100 * probabilities.fraud) + Math.round(20 * Math.min(1, totalWeight)));
    if (links.some((l) => l.verdict === 'malicious')) riskScore = Math.max(riskScore, ctx.thresholds.high); // §13.5 taban
    const riskLevel = riskLevelOf(riskScore, ctx.thresholds);
    const category = topCategory(triggers);

    const messageId = id.message(createdAt);
    const message = {
      _id: messageId, userId: user._id, channel, sender, ...deriveSenderFields(channel, sender), text,
      analysis: { label, riskScore, riskLevel, modelVersion: ctx.modelVersion }, links, createdAt,
    };
    if (channel === 'email' && sender) message.subject = label === 'fraud' ? 'Önemli: hesabınızla ilgili bildirim' : 'Bilgilendirme';
    out.messages.push(message);

    const steps = [{ name: 'classify', durationMs: f.number.int({ min: 15, max: 80 }) }];
    if (links.length) steps.push({ name: 'link_check', durationMs: f.number.int({ min: 40, max: 400 }) });
    if (sender && channel !== 'email') steps.push({ name: 'reported_number', durationMs: f.number.int({ min: 1, max: 6 }) });
    steps.push({ name: 'persist', durationMs: f.number.int({ min: 4, max: 20 }) });
    const recommendations = [];
    if (riskLevel !== 'low') recommendations.push('Bağlantılara tıklamayın.', 'Kurumu resmi numarasından arayın.');
    if (links.some((l) => l.verdict === 'malicious')) recommendations.push('Mesajdaki bağlantı zararlı olarak işaretlendi.');
    const analysis = {
      _id: id.analysis(createdAt), messageId, userId: user._id, label, probabilities, riskScore, riskLevel,
      modelVersion: ctx.modelVersion, triggers,
      matchedPatternIds: [...new Set(triggers.map((t) => t.patternCode))].map((code) => ctx.patternIds.get(code)).filter(Boolean),
      recommendations, familyNotified: false, steps, createdAt,
    };
    out.analysis_results.push(analysis);
    out.risk_events.push({ ts: createdAt, meta: { label, riskLevel, channel, category }, riskScore });

    // daily_stats: recordAnalysisStats() ile aynı anahtarlar, toplu hesap.
    const { day, hour: hh, dayStart } = istanbulDay(createdAt);
    let bucket = daily.get(day);
    if (!bucket) {
      bucket = {
        _id: day, date: dayStart,
        totals: {
          count: 0, riskScoreSum: 0, label: { normal: 0, advertisement: 0, fraud: 0 },
          riskLevel: { low: 0, medium: 0, high: 0 }, channel: { sms: 0, whatsapp: 0, email: 0 },
        },
        hourly: {}, updatedAt: createdAt,
      };
      daily.set(day, bucket);
    }
    bucket.totals.count += 1;
    bucket.totals.riskScoreSum += riskScore;
    bucket.totals.label[label] += 1;
    bucket.totals.riskLevel[riskLevel] += 1;
    bucket.totals.channel[channel] += 1;
    bucket.hourly[hh] ??= { count: 0, fraud: 0 };
    bucket.hourly[hh].count += 1;
    if (label === 'fraud') bucket.hourly[hh].fraud += 1;
    if (createdAt > bucket.updatedAt) bucket.updatedAt = createdAt;

    if (riskLevel === 'high') {
      const key = user._id.toHexString();
      if (!highByUser.has(key)) highByUser.set(key, []);
      highByUser.get(key).push({ message, analysis });
    }
    if (label === 'fraud' && sender && sender.startsWith('+') && channel !== 'email') {
      fraudMessagesWithPhone.push({ message, category });
    }
  }
  out.daily_stats = [...daily.values()].sort((a, b) => a._id.localeCompare(b._id));
  for (const doc of linkCache.values()) {
    out.link_checks.push({
      _id: id.linkCheck(doc.checkedAt), ...doc,
      // Kuralda clean 30 dk, malicious cacheDuration kadar kalır. Seed kayıtları demo süresince
      // TTL ile silinmesin diye 30 gün sonra dolar (README "TTL ve seed").
      expiresAt: new Date(now.getTime() + 30 * DAY),
    });
  }

  // ---------- notifications ----------
  const notify = ({ eventType, channel, recipient, email, payload, eventKey, vars, at, readable = true }) => {
    const template = templates.get(`${eventType}:${channel}`);
    const recipientKey = recipient ? recipient._id.toHexString() : email;
    const base = {
      _id: id.notification(at), userId: recipient ? recipient._id : null, eventType, channel, payload,
      title: render(template?.subject, vars), body: render(template?.body, vars),
      dedupeKey: `${eventType}:${eventKey}:${recipientKey}:${channel}`, createdAt: at,
    };
    if (channel === 'in_app') {
      const readAt = readable && nowMs - at.getTime() > 2 * DAY && f.datatype.boolean({ probability: 0.7 }) ? between(f, at, now) : null;
      out.notifications.push({ ...base, status: 'sent', attempts: 0, nextAttemptAt: null, lastError: null, readAt, sentAt: at });
    } else if (f.datatype.boolean({ probability: 0.03 })) {
      out.notifications.push({ ...base, status: 'failed', attempts: 3, nextAttemptAt: null, lastError: 'connect ECONNREFUSED mailpit:1025', readAt: null, sentAt: null });
    } else {
      out.notifications.push({ ...base, status: 'sent', attempts: 1, nextAttemptAt: null, lastError: null, readAt: null, sentAt: new Date(at.getTime() + 2000) });
    }
  };
  const prefsOf = (user) => user.preferences?.notifications ?? { email: true, inApp: true };

  // HIGH_RISK_DETECTED: korunan kişinin yüksek riskli mesajı → gruba katılmış guardian'lar.
  for (const [ownerKey, group] of groupOfOwner) {
    const protectedUser = userById.get(ownerKey);
    for (const { message, analysis } of highByUser.get(ownerKey) ?? []) {
      let recipients = 0;
      for (const member of group.members) {
        if (member.role !== 'guardian' || member.joinedAt > message.createdAt) continue;
        const guardian = userById.get(member.userId.toHexString());
        const prefs = prefsOf(guardian);
        if (!prefs.email && !prefs.inApp) continue;
        recipients += 1;
        const payload = { messageId: message._id.toHexString(), riskScore: analysis.riskScore, riskLevel: 'high', label: analysis.label };
        const vars = { recipientName: guardian.fullName, protectedName: protectedUser.fullName, riskScore: analysis.riskScore, appUrl: APP_URL };
        const at = new Date(message.createdAt.getTime() + 1000);
        if (prefs.inApp) notify({ eventType: 'HIGH_RISK_DETECTED', channel: 'in_app', recipient: guardian, payload, eventKey: payload.messageId, vars, at });
        if (prefs.email) notify({ eventType: 'HIGH_RISK_DETECTED', channel: 'email', recipient: guardian, payload, eventKey: payload.messageId, vars, at });
      }
      if (recipients > 0) {
        analysis.familyNotified = true;
        analysis.steps.push({ name: 'notify', durationMs: f.number.int({ min: 8, max: 60 }) });
      }
    }
  }

  // FAMILY_INVITE: e-posta her zaman; in_app yalnız davetlinin hesabı varsa ve inApp açıksa.
  const userByEmail = new Map(allUsers.map((u) => [u.email, u]));
  for (const group of out.family_groups) {
    const inviter = userById.get(group.ownerId.toHexString());
    for (const invite of group.invites) {
      const at = new Date(invite.expiresAt.getTime() - 7 * DAY);
      const invitee = userByEmail.get(invite.email) ?? null;
      const payload = { groupId: group._id.toHexString(), email: invite.email, token: invite.token };
      const vars = { inviterName: inviter.fullName, groupName: group.name, inviteUrl: `${APP_URL}/family/invites/${invite.token}`, expiresAt: ddmmyyyy(invite.expiresAt) };
      notify({ eventType: 'FAMILY_INVITE', channel: 'email', recipient: invitee, email: invite.email, payload, eventKey: invite.token, vars, at });
      if (invitee && prefsOf(invitee).inApp) notify({ eventType: 'FAMILY_INVITE', channel: 'in_app', recipient: invitee, payload, eventKey: invite.token, vars, at });
    }
  }

  // ---------- complaints + institution_complaints + reported_numbers ----------
  const STATUS_TEXT = { in_review: 'incelemeye alındı', resolved: 'sonuçlandı', rejected: 'reddedildi' };
  const INSTITUTION = { received: 'RECEIVED', in_review: 'IN_REVIEW', resolved: 'RESOLVED', rejected: 'REJECTED' };
  const usedComplaintNos = new Set();
  const reported = new Map();
  const picks = f.helpers.arrayElements(fraudMessagesWithPhone, Math.min(size.complaints, fraudMessagesWithPhone.length));
  for (const { message, category } of picks) {
    const user = userById.get(message.userId.toHexString());
    const createdAt = new Date(Math.min(nowMs - MINUTE, message.createdAt.getTime() + f.number.int({ min: 2 * MINUTE, max: 2 * DAY })));
    if (createdAt < message.createdAt) continue;
    const plan = f.helpers.weightedArrayElement([
      { value: 'resolved', weight: 30 }, { value: 'rejected', weight: 15 }, { value: 'in_review', weight: 30 },
      { value: 'received', weight: 20 }, { value: 'failed', weight: 3 }, { value: 'pending', weight: 2 },
    ]);
    const clientReferenceNo = message._id.toHexString();
    const history = [{ status: 'pending', at: createdAt, note: null }];
    let complaintNo = null;
    let rawSoapEnvelope = null;
    const request = soapRequest({ clientReferenceNo, reportedNumber: message.sender, messageText: message.text, category, reporterId: user._id.toHexString() });
    if (plan === 'failed') {
      history.push({ status: 'failed', at: new Date(createdAt.getTime() + 5000), note: 'SOAP: connect ECONNREFUSED complaint-soap:8080' });
      rawSoapEnvelope = { request, response: null };
    } else if (plan !== 'pending') {
      const receivedAt = new Date(createdAt.getTime() + 1000);
      do complaintNo = `CMP-${receivedAt.getUTCFullYear()}-${f.string.alphanumeric({ length: 8, casing: 'upper' })}`; while (usedComplaintNos.has(complaintNo));
      usedComplaintNos.add(complaintNo);
      history.push({ status: 'received', at: receivedAt, note: 'CreateComplaint OK' });
      rawSoapEnvelope = { request, response: soapResponse(complaintNo, receivedAt) };
      let at = receivedAt;
      for (const next of { received: [], in_review: ['in_review'], resolved: ['in_review', 'resolved'], rejected: ['in_review', 'rejected'] }[plan]) {
        at = new Date(at.getTime() + f.number.int({ min: 10 * MINUTE, max: 3 * DAY }));
        if (at > now) break;
        history.push({ status: next, at, note: `GetComplaintStatus: ${INSTITUTION[next]}` });
      }
    }
    const last = history.at(-1);
    const complaint = {
      _id: id.complaint(createdAt), userId: user._id, messageId: message._id, reportedNumber: message.sender, category,
      clientReferenceNo, complaintNo, status: last.status, statusHistory: history, rawSoapEnvelope, createdAt, updatedAt: last.at,
    };
    // Eşitleme işi (gateway, K3-08) açık ihbarları turda 100'er sorar, hiç sorulmamış (lastSyncedAt yok)
    // olanlar önce. Seed'in yüzlerce açık ihbarı sorulmuş sayılmazsa seed'den sonra açılan ihbarın önüne
    // geçer ve durumu dakikalarca ilerlemez. Açık olan bir dakika önce, kapanan son değişiminde sorulmuştur.
    if (complaintNo) {
      const open = last.status === 'received' || last.status === 'in_review';
      complaint.lastSyncedAt = open ? new Date(Math.max(last.at.getTime(), nowMs - MINUTE)) : last.at;
    }
    out.complaints.push(complaint);
    audit(createdAt, 'complaints.create', user, { type: 'complaints', id: complaint._id.toHexString() }, { category });

    if (complaintNo) {
      out.institution_complaints.push({
        _id: id.institution(history[1].at), complaintNo, clientReferenceNo, reportedNumber: message.sender,
        messageText: message.text, category, reporterId: user._id.toHexString(), status: INSTITUTION[last.status],
        receivedAt: history[1].at, updatedAt: last.at,
      });
    }
    const counter = reported.get(message.sender) ?? { count: 0, first: createdAt, last: createdAt };
    counter.count += 1;
    if (createdAt < counter.first) counter.first = createdAt;
    if (createdAt > counter.last) counter.last = createdAt;
    reported.set(message.sender, counter);

    // COMPLAINT_STATUS_CHANGED: eşitleme işinin gördüğü her durum değişimi, ihbar sahibine.
    const prefs = prefsOf(user);
    for (const entry of history) {
      if (!STATUS_TEXT[entry.status]) continue;
      const payload = { complaintId: complaint._id.toHexString(), complaintNo, status: entry.status };
      const vars = { recipientName: user.fullName, complaintNo, statusText: STATUS_TEXT[entry.status], appUrl: APP_URL };
      const eventKey = `${payload.complaintId}:${entry.status}`;
      if (prefs.inApp) notify({ eventType: 'COMPLAINT_STATUS_CHANGED', channel: 'in_app', recipient: user, payload, eventKey, vars, at: entry.at });
      if (prefs.email) notify({ eventType: 'COMPLAINT_STATUS_CHANGED', channel: 'email', recipient: user, payload, eventKey, vars, at: entry.at });
    }
  }
  for (const [number, counter] of reported) {
    out.reported_numbers.push({ _id: id.reported(counter.first), number, reportCount: counter.count, firstReportedAt: counter.first, lastReportedAt: counter.last });
  }

  // ---------- user_feedback ----------
  for (const message of f.helpers.arrayElements(out.messages, size.feedback)) {
    const user = userById.get(message.userId.toHexString());
    const createdAt = new Date(Math.min(nowMs, message.createdAt.getTime() + f.number.int({ min: MINUTE, max: DAY })));
    const isCorrect = f.datatype.boolean({ probability: 0.6 });
    const status = f.helpers.weightedArrayElement([{ value: 'pending', weight: 5 }, { value: 'approved', weight: 3 }, { value: 'rejected', weight: 2 }]);
    const reviewer = status === 'pending' ? null : f.helpers.arrayElement(admins);
    const reviewedAt = reviewer ? between(f, createdAt, now) : null;
    const feedback = {
      _id: id.feedback(createdAt), userId: user._id, messageId: message._id, messageText: message.text, isCorrect,
      suggestedLabel: isCorrect ? null : f.helpers.arrayElement(['normal', 'advertisement', 'fraud'].filter((l) => l !== message.analysis.label)),
      note: !isCorrect && f.datatype.boolean({ probability: 0.4 }) ? f.helpers.arrayElement(['Bildiğim bir numara.', 'Bu bir reklam.', 'Bence dolandırıcılık.']) : null,
      status, reviewedBy: reviewer ? reviewer._id : null, reviewedAt, usedInModelVersion: null, createdAt,
    };
    out.user_feedback.push(feedback);
    if (reviewer) audit(reviewedAt, 'admin.feedback.review', reviewer, { type: 'user_feedback', id: feedback._id.toHexString() }, { status });
  }

  // admin.settings.update: eşiklerin seed değerine geri alındığı iki kayıt (geçmişi göstermek için).
  const settingsAdmin = admins[0];
  for (const [key, before, after] of [['risk.highThreshold', 75, ctx.thresholds.high], ['risk.mediumThreshold', 35, ctx.thresholds.medium]]) {
    audit(between(f, windowStart, now), 'admin.settings.update', settingsAdmin, { type: 'settings', id: key }, { before, after });
  }

  return out;
}

// Zarflar docs/soap-examples.md §1 ile aynı: sarmalayıcı CreateComplaint, ad alanı urn:fraudshield:complaint:v1 (#93).
const xml = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function soapRequest({ clientReferenceNo, reportedNumber, messageText, category, reporterId }) {
  return '<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>'
    + '<CreateComplaint xmlns="urn:fraudshield:complaint:v1">'
    + `<clientReferenceNo>${clientReferenceNo}</clientReferenceNo><reportedNumber>${xml(reportedNumber)}</reportedNumber>`
    + `<messageText>${xml(messageText)}</messageText><category>${category}</category><reporterId>${reporterId}</reporterId>`
    + '</CreateComplaint></soap:Body></soap:Envelope>';
}
function soapResponse(complaintNo, receivedAt) {
  return '<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/"><soap:Body>'
    + '<CreateComplaintResponse xmlns="urn:fraudshield:complaint:v1">'
    + `<complaintNo>${complaintNo}</complaintNo><status>RECEIVED</status><receivedAt>${receivedAt.toISOString().replace(/\.\d{3}Z$/, 'Z')}</receivedAt>`
    + '</CreateComplaintResponse></soap:Body></soap:Envelope>';
}

module.exports = { generateVolume, riskLevelOf, soapRequest, soapResponse, FULL, SMALL, DAYS, idFactory };

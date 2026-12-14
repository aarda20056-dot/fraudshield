// Senaryoların bağımlılık denetimleri. Her denetim eksikse atlama nedenini
// (string), varsa null döndürür; senaryo bu nedenle t.skip() yapar, başarısız olmaz.
//
// Sahte (mock) modül tanıma: gateway/src/modules/index.js'te `servesMocks`
// true olan modüller mocks/<operationId>.json gövdesini ne gönderilirse
// gönderilsin aynen döndürür. Bu bayrak HTTP'den görünmediği için davranıştan
// anlaşılır:
//   - messages: analyzeMessage.json her istekte aynı id'yi ve geçmiş bir
//     createdAt'i (2026-12-09) döndürür; gerçek analiz her istekte yeni kayıt açar.
//   - complaints: createComplaint.json var olmayan messageId için de 201 döner;
//     gerçek modül 404 NOT_FOUND döndürür.
//   - notifications: listNotifications.json yeni açılmış kullanıcıya da dolu
//     liste döndürür ve PUT tercihleri saklamaz.
//   - family-alerts: listFamilyAlerts.json guardian olmayana da dolu liste döndürür.
import { randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { DESTRUCTIVE } from './config.mjs';
import { api } from './http.mjs';
import { mailpitVersion } from './mailpit.mjs';

const run = promisify(execFile);

export const WAITING = Object.freeze({
  analyze: 'K2-08 (#110) bekleniyor: POST /messages/analyze sahte (mocks) yanıt veriyor',
  complaints: 'K2-09 (#137) bekleniyor: POST /complaints sahte (mocks) yanıt veriyor',
  notifications: 'K3-09 (#154) bekleniyor: GET /notifications ve tercih uçları sahte (mocks) yanıt veriyor',
  familyAlerts: 'K3-09 (#154) bekleniyor: GET /family-alerts sahte (mocks) yanıt veriyor',
  mailpit: 'Mailpit HTTP API\'sine ulaşılamıyor (E2E_MAILPIT_URL)',
  docker: 'docker CLI ya da compose konteyneri bulunamadı (E2E_COMPOSE_PROJECT)',
  destructive: 'servis durduran adım: E2E_DESTRUCTIVE=1 ile koşar',
});

const isRecent = (iso) => Math.abs(Date.now() - Date.parse(iso)) < 10 * 60 * 1000;

/** Bir kez analiz ettirir; gerçekse sonucu da döndürür (çağıran yeniden kullanabilir). */
export async function analyzeDependency(user) {
  const first = await api('POST', '/messages/analyze', {
    token: user.token,
    body: { text: 'Merhaba, akşam yemeğe geliyor musun?', channel: 'sms', sender: null },
  });
  if (first.status !== 200) return `${WAITING.analyze} (HTTP ${first.status})`;
  const second = await api('POST', '/messages/analyze', {
    token: user.token,
    body: { text: 'Toplantı yarın saat onda.', channel: 'sms', sender: null },
  });
  const mocked = first.body.id === second.body?.id || !isRecent(first.body.createdAt);
  return mocked ? WAITING.analyze : null;
}

export async function complaintsDependency(user) {
  const unknownMessageId = randomBytes(12).toString('hex');
  const response = await api('POST', '/complaints', { token: user.token, body: { messageId: unknownMessageId } });
  return response.status === 404 ? null : `${WAITING.complaints} (bilinmeyen messageId için HTTP ${response.status})`;
}

/** Yeni açılmış (hiç olayı olmayan) kullanıcıyla çağrılmalıdır; tercihlerini değiştirip geri alır. */
export async function notificationsDependency(freshUser) {
  const list = await api('GET', '/notifications', { token: freshUser.token });
  if (list.status !== 200 || list.body.total !== 0) return WAITING.notifications;
  const probe = { email: false, inApp: true, shareMessageText: true };
  const put = await api('PUT', '/users/me/notification-preferences', { token: freshUser.token, body: probe });
  const get = await api('GET', '/users/me/notification-preferences', { token: freshUser.token });
  const stored = put.status === 200 && get.status === 200 && JSON.stringify(get.body) === JSON.stringify(probe);
  await api('PUT', '/users/me/notification-preferences', {
    token: freshUser.token,
    body: { email: true, inApp: true, shareMessageText: false },
  });
  return stored ? null : WAITING.notifications;
}

/** Hiçbir grupta guardian olmayan kullanıcıyla çağrılmalıdır. */
export async function familyAlertsDependency(outsider) {
  const response = await api('GET', '/family-alerts', { token: outsider.token });
  return response.status === 200 && response.body.total === 0 ? null : WAITING.familyAlerts;
}

export async function mailpitDependency() {
  return (await mailpitVersion()) ? null : WAITING.mailpit;
}

export function destructiveDependency() {
  return DESTRUCTIVE ? null : WAITING.destructive;
}

export async function dockerDependency(containerId) {
  try {
    await run('docker', ['version', '--format', '{{.Client.Version}}']);
    return (await containerId()) ? null : WAITING.docker;
  } catch {
    return WAITING.docker;
  }
}

/** İlk eksik bağımlılığın nedenini döndürür (sırayla denetler). */
export async function firstMissing(...checks) {
  for (const check of checks) {
    const reason = await check();
    if (reason) return reason;
  }
  return null;
}

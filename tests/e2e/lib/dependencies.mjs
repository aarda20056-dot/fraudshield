// Senaryoların bağımlılık denetimleri. Her denetim null (koş) ya da skip
// nedeni (string) döndürür; beklenmeyen hata durumunda FIRLATIR ve test
// başarısız olur. Sınıflandırma kuralları ve sahte yanıt imzaları classify.mjs'te.
//
//   skip: sahte modül davranışı kanıtlandı (mocks imzası), E2E_DESTRUCTIVE
//         verilmedi, ya da eksik bağımlılık E2E_ALLOW_MISSING ile açıkça seçildi
//   fail: beklenmeyen HTTP durumu, 401/403, bağlantı hatası, tutarsız gövde
import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { promisify } from 'node:util';
import {
  classifyAnalyze, classifyComplaints, classifyFamilyAlerts, classifyNotifications,
  decide, error, parseAllowMissing, ready,
} from './classify.mjs';
import { DESTRUCTIVE } from './config.mjs';
import { api } from './http.mjs';
import { mailpitVersion } from './mailpit.mjs';

const run = promisify(execFile);

/** E2E_ALLOW_MISSING: açıkça eksik sayılabilecek bağımlılıklar (README). */
export const ALLOW_MISSING = parseAllowMissing(process.env.E2E_ALLOW_MISSING);

export const DESTRUCTIVE_SKIP = 'servis durduran adım: E2E_DESTRUCTIVE=1 ile koşar';

/** Yoklama sırasında fırlayan ağ hatasını (bağlantı reddi, zaman aşımı) error sonucuna çevirir. */
async function probe(what, body) {
  try {
    return await body();
  } catch (cause) {
    return error(`${what}: istek tamamlanamadı (${cause?.cause?.code ?? cause?.name ?? 'hata'}: ${cause?.message})`);
  }
}

const analyze = (user, text) => api('POST', '/messages/analyze', {
  token: user.token,
  body: { text, channel: 'sms', sender: null },
});

export async function analyzeDependency(user, { allowMissing = ALLOW_MISSING } = {}) {
  const outcome = await probe('POST /messages/analyze', async () => {
    const first = await analyze(user, 'Merhaba, akşam yemeğe geliyor musun?');
    if (first.status !== 200) return classifyAnalyze(first);
    return classifyAnalyze(first, await analyze(user, 'Toplantı yarın saat onda.'));
  });
  return decide('messages', outcome, allowMissing);
}

export async function complaintsDependency(user, { allowMissing = ALLOW_MISSING } = {}) {
  const outcome = await probe('POST /complaints', async () => classifyComplaints(
    await api('POST', '/complaints', { token: user.token, body: { messageId: randomBytes(12).toString('hex') } }),
  ));
  return decide('complaints', outcome, allowMissing);
}

const PROBE_PREFERENCES = Object.freeze({ email: false, inApp: true, shareMessageText: true });
const DEFAULT_PREFERENCES = Object.freeze({ email: true, inApp: true, shareMessageText: false });

/** Yeni açılmış (hiç olayı olmayan) kullanıcıyla çağrılmalıdır; tercihlerini değiştirip geri alır. */
export async function notificationsDependency(freshUser, { allowMissing = ALLOW_MISSING } = {}) {
  const outcome = await probe('GET /notifications', async () => {
    const list = await api('GET', '/notifications', { token: freshUser.token });
    const listOnly = classifyNotifications({ list });
    if (listOnly.status === 'mock' || list.status !== 200 || list.body?.total !== 0) return listOnly;
    const put = await api('PUT', '/users/me/notification-preferences', { token: freshUser.token, body: PROBE_PREFERENCES });
    const get = await api('GET', '/users/me/notification-preferences', { token: freshUser.token });
    await api('PUT', '/users/me/notification-preferences', { token: freshUser.token, body: DEFAULT_PREFERENCES });
    return classifyNotifications({ list, put, get, probe: PROBE_PREFERENCES });
  });
  return decide('notifications', outcome, allowMissing);
}

/** Hiçbir grupta guardian olmayan kullanıcıyla çağrılmalıdır. */
export async function familyAlertsDependency(outsider, { allowMissing = ALLOW_MISSING } = {}) {
  const outcome = await probe('GET /family-alerts', async () => classifyFamilyAlerts(
    await api('GET', '/family-alerts', { token: outsider.token }),
  ));
  return decide('family-alerts', outcome, allowMissing);
}

export async function mailpitDependency({ allowMissing = ALLOW_MISSING, version = mailpitVersion } = {}) {
  const outcome = (await version()) ? ready() : error('Mailpit HTTP API\'sine ulaşılamıyor (E2E_MAILPIT_URL)');
  return decide('mailpit', outcome, allowMissing);
}

export function destructiveDependency() {
  return DESTRUCTIVE ? null : DESTRUCTIVE_SKIP;
}

export async function dockerDependency(containerId, { allowMissing = ALLOW_MISSING } = {}) {
  const outcome = await probe('docker', async () => {
    await run('docker', ['version', '--format', '{{.Client.Version}}']);
    return (await containerId()) ? ready() : error('compose konteyneri bulunamadı (E2E_COMPOSE_PROJECT)');
  });
  return decide('docker', outcome, allowMissing);
}

/** İlk eksik bağımlılığın skip nedenini döndürür (sırayla denetler; hata fırlatır). */
export async function firstMissing(...checks) {
  for (const check of checks) {
    const reason = await check();
    if (reason) return reason;
  }
  return null;
}

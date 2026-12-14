// Bağımlılık yoklamalarının sınıflandırılması (ağ yok, saf fonksiyonlar).
// Her yoklama üç sonuçtan birine varır:
//   ready → bağımlılık gerçek, senaryo koşar
//   mock  → sahte modül davranışı KANITLANDI (mocks/<operationId>.json imzası) → nedeniyle skip
//   error → diğer her şey (beklenmeyen HTTP durumu, 401/403, bağlantı hatası, tutarsız gövde)
//           → test başarısız olur; yalnız E2E_ALLOW_MISSING ile açıkça seçilmişse skip
// Böylece gerçek modül bağlandıktan sonra çıkan bir 500/503 "eksik özellik" gibi atlanmaz.

/**
 * Sahte yanıtların imzaları: gateway/src/modules/<modül>/mocks/*.json içindeki
 * sabit kimlikler (main 7121205'te doğrulandı). Gerçek modül bu kimlikleri üretemez
 * (ObjectId'ler zaman damgalı; 6650a… 2024 tarihli ve seed'de yok).
 */
export const MOCK_SIGNATURES = Object.freeze({
  analyzeMessage: { id: '6650a0000000000000000051', createdAt: '2026-12-09T09:15:00Z' },
  createComplaint: { id: '6650a0000000000000000121', complaintNo: 'CMP-2026-7K2Q9XHB' },
  listNotificationIds: ['6650a0000000000000000141', '6650a0000000000000000143'],
  listFamilyAlertsMessageId: '6650a0000000000000000051',
});

/** Bilinen bağımlılık adları; E2E_ALLOW_MISSING bunlardan oluşur. */
export const DEPENDENCY_NAMES = Object.freeze([
  'messages', 'complaints', 'notifications', 'family-alerts', 'mailpit', 'docker',
]);

export const WAITING = Object.freeze({
  messages: 'K2-08 (#110) bekleniyor: POST /messages/analyze sahte (mocks) yanıt veriyor',
  complaints: 'K2-09 (#137) bekleniyor: POST /complaints sahte (mocks) yanıt veriyor',
  notifications: 'K3-09 (#154) bekleniyor: GET /notifications sahte (mocks) yanıt veriyor',
  'family-alerts': 'K3-09 (#154) bekleniyor: GET /family-alerts sahte (mocks) yanıt veriyor',
});

export const ready = () => ({ status: 'ready' });
export const mock = (name) => ({ status: 'mock', reason: WAITING[name] });
export const error = (reason) => ({ status: 'error', reason });

const describe = (response) => {
  const code = response?.body && typeof response.body === 'object' ? response.body.code : undefined;
  return `HTTP ${response?.status}${code ? ` ${code}` : ''}`;
};

/** 401/403 için yol gösteren, diğerleri için genel "beklenmeyen yanıt" iletisi. */
function unexpected(what, response) {
  if (response?.status === 401) return error(`${what}: ${describe(response)}; kimlik doğrulama başarısız (JWT_SECRET/oturum?)`);
  if (response?.status === 403) {
    return error(`${what}: ${describe(response)}; rolde izin yok (roles seed'i eksik mi? npm run seed)`);
  }
  return error(`${what}: beklenmeyen yanıt ${describe(response)}`);
}

/** E2E_ALLOW_MISSING="messages,mailpit" → Set; bilinmeyen ad hata (yazım yanlışı sessiz geçmesin). */
export function parseAllowMissing(value = '') {
  const names = value.split(',').map((name) => name.trim()).filter(Boolean);
  const unknown = names.filter((name) => !DEPENDENCY_NAMES.includes(name));
  if (unknown.length > 0) {
    throw new Error(`E2E_ALLOW_MISSING içinde bilinmeyen ad: ${unknown.join(', ')} (geçerli: ${DEPENDENCY_NAMES.join(', ')})`);
  }
  return new Set(names);
}

/**
 * Sonucu senaryo kararına çevirir: null → koş, string → skip nedeni.
 * error sonucunda, ad allowMissing içinde değilse fırlatır (test başarısız).
 */
export function decide(name, outcome, allowMissing) {
  if (outcome.status === 'ready') return null;
  if (outcome.status === 'mock') return outcome.reason;
  if (allowMissing.has(name)) return `${name} eksik, E2E_ALLOW_MISSING ile atlandı: ${outcome.reason}`;
  throw new Error(`${name} bağımlılığı hazır değil: ${outcome.reason} (bilerek atlamak için E2E_ALLOW_MISSING=${name})`);
}

/** İki ardışık POST /messages/analyze yanıtı. */
export function classifyAnalyze(first, second) {
  if (first?.status !== 200) return unexpected('POST /messages/analyze', first);
  if (second?.status !== 200) return unexpected('POST /messages/analyze (ikinci)', second);
  const signature = MOCK_SIGNATURES.analyzeMessage;
  const isMock = (body) => body?.id === signature.id && body?.createdAt === signature.createdAt;
  if (isMock(first.body) && isMock(second.body)) return mock('messages');
  if (typeof first.body?.id !== 'string' || typeof second.body?.id !== 'string') {
    return error('POST /messages/analyze: 200 gövdesinde id yok');
  }
  if (first.body.id === second.body.id) return error('POST /messages/analyze: iki ayrı analiz aynı id ile döndü');
  return ready();
}

/** Var olmayan bir messageId ile POST /complaints yanıtı. */
export function classifyComplaints(response) {
  if (response?.status === 404 && response.body?.code === 'NOT_FOUND') return ready();
  const signature = MOCK_SIGNATURES.createComplaint;
  if (response?.status === 201 && response.body?.id === signature.id && response.body?.complaintNo === signature.complaintNo) {
    return mock('complaints');
  }
  return unexpected('POST /complaints (bilinmeyen messageId, 404 beklenir)', response);
}

/**
 * Yeni açılmış kullanıcının GET /notifications yanıtı ve tercih gidiş-dönüşü
 * (put/get yalnız liste gerçekse yapılır; yoksa undefined).
 */
export function classifyNotifications({ list, put, get, probe }) {
  if (list?.status !== 200) return unexpected('GET /notifications', list);
  const ids = Array.isArray(list.body?.items) ? list.body.items.map((item) => item?.id) : null;
  if (!ids) return error('GET /notifications: 200 gövdesinde items yok');
  if (MOCK_SIGNATURES.listNotificationIds.every((id) => ids.includes(id))) return mock('notifications');
  if (list.body.total !== 0) return error(`GET /notifications: yeni kullanıcının listesi boş değil (total ${list.body.total})`);
  if (!put || !get) return error('tercih gidiş-dönüşü yapılmadı');
  if (put.status !== 200) return unexpected('PUT /users/me/notification-preferences', put);
  if (get.status !== 200) return unexpected('GET /users/me/notification-preferences', get);
  const same = ['email', 'inApp', 'shareMessageText'].every((key) => get.body?.[key] === probe[key]);
  return same ? ready() : error(`tercih saklanmadı: gönderilen ${JSON.stringify(probe)}, okunan ${JSON.stringify(get.body)}`);
}

/** Guardian olmayan kullanıcının GET /family-alerts yanıtı. */
export function classifyFamilyAlerts(response) {
  if (response?.status !== 200) return unexpected('GET /family-alerts', response);
  const items = response.body?.items;
  if (!Array.isArray(items)) return error('GET /family-alerts: 200 gövdesinde items yok');
  if (items.some((item) => item?.messageId === MOCK_SIGNATURES.listFamilyAlertsMessageId)) return mock('family-alerts');
  if (response.body.total !== 0) return error(`GET /family-alerts: guardian olmayana dolu liste (total ${response.body.total})`);
  return ready();
}

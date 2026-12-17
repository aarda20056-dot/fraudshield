// Mailpit HTTP API yardımcıları. Uç yolları Mailpit v1.34.1 ile doğrulandı
// (compose'taki imaj axllent/mailpit:v1.34.1; GET /api/v1/info → Version):
//   GET /api/v1/info                     sürüm ve sayaçlar
//   GET /api/v1/search?query=to:"<adres>" alıcıya göre özet liste {messages: [{ID, Subject, ...}]}
//   GET /api/v1/message/<ID>             tam ileti {Text, HTML, ...}
import { MAILPIT_URL, NOTIFY_TIMEOUT_MS, REQUEST_TIMEOUT_MS } from './config.mjs';
import { pollUntil } from './poll.mjs';

async function getJson(path, searchParams = {}) {
  const url = new URL(path, MAILPIT_URL);
  for (const [key, value] of Object.entries(searchParams)) url.searchParams.set(key, value);
  const response = await fetch(url, { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`Mailpit ${url.pathname}: HTTP ${response.status}`);
  return response.json();
}

/** Mailpit'e ulaşılabiliyorsa sürümünü, değilse null döndürür. */
export async function mailpitVersion() {
  try {
    return (await getJson('/api/v1/info')).Version ?? null;
  } catch {
    return null;
  }
}

/** Alıcıya giden iletilerin özetleri (yeniden eskiye). */
export async function messagesTo(email) {
  const { messages = [] } = await getJson('/api/v1/search', { query: `to:"${email}"`, limit: '50' });
  return messages;
}

export async function messageText(id) {
  return (await getJson(`/api/v1/message/${encodeURIComponent(id)}`)).Text ?? '';
}

const INVITE_LINK = /\/family\/invites\/([0-9a-f]{64})\b/;

/** Davet e-postası gelene dek yoklar; bağlantıdaki token'ı ve iletinin kimliğini döndürür. */
export async function waitForInviteToken(email) {
  return pollUntil(
    async () => {
      for (const message of await messagesTo(email)) {
        const match = INVITE_LINK.exec(await messageText(message.ID));
        if (match) return { token: match[1], messageId: message.ID };
      }
      return null;
    },
    { timeoutMs: NOTIFY_TIMEOUT_MS, what: `${email} adresine davet e-postası` },
  );
}

/** `known` kümesinde olmayan yeni bir ileti gelene dek yoklar. */
export async function waitForNewMessage(email, known) {
  return pollUntil(
    async () => (await messagesTo(email)).find((message) => !known.has(message.ID)) ?? null,
    { timeoutMs: NOTIFY_TIMEOUT_MS, what: `${email} adresine yeni e-posta` },
  );
}

export async function messageIdsTo(email) {
  return new Set((await messagesTo(email)).map((message) => message.ID));
}

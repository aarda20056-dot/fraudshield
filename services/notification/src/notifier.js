// Olay → alıcılar → kanal kayıtları (sözleşme §1-§4).
//
// Kayıtlar yanıt dönmeden yazılır; e-posta gönderimi yanıtı beklemez (yanıttan sonra
// delivery.attempt ile başlar). Aynı olay ikinci kez gelirse dedupeKey sayesinde yeni kayıt
// açılmaz, var olanların kimlikleri döner ve e-posta yeniden gönderilmez.
import { dedupeKey, resolveRecipients } from './recipients.js';
import { renderTemplate, TemplateError } from './templates.js';
import { RETRY_DELAYS_MS } from './delivery.js';

const STATUS_TEXT = { in_review: 'incelemeye alındı', resolved: 'sonuçlandı', rejected: 'reddedildi' };
const INVITE_DAYS = 7;

const dateTr = new Intl.DateTimeFormat('tr-TR', {
  day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Istanbul',
});

/** Olayın bütün alıcıları için ortak şablon değişkenleri. */
async function eventVariables({ eventType, userId, payload }, repository, config, at) {
  const appUrl = config.frontendBaseUrl;
  switch (eventType) {
    case 'HIGH_RISK_DETECTED': {
      const subject = await repository.findUserById(userId);
      return { protectedName: subject?.fullName ?? 'Yakınınız', riskScore: payload.riskScore, appUrl };
    }
    case 'FAMILY_INVITE': {
      const [inviter, invite] = await Promise.all([
        repository.findUserById(userId),
        repository.findInvite(payload.groupId, payload.token),
      ]);
      const expiresAt = invite?.expiresAt ?? new Date(at.getTime() + INVITE_DAYS * 86_400_000);
      return {
        inviterName: inviter?.fullName ?? 'Bir yakınınız',
        groupName: invite?.groupName ?? 'Aile grubu',
        inviteUrl: `${appUrl}/family/invites/${payload.token}`,
        expiresAt: dateTr.format(expiresAt),
      };
    }
    case 'COMPLAINT_STATUS_CHANGED':
      return { complaintNo: payload.complaintNo, statusText: STATUS_TEXT[payload.status], appUrl };
    default:
      return { appUrl };
  }
}

/**
 * Bir alıcının bir kanalı için yazılacak kayıt. in_app doğrudan `sent`, email `queued`;
 * şablon yoksa ya da geçersizse `failed` (alıcı sayılmaz).
 */
function channelRecord({ event, recipient, channel, shared, at, template, log }) {
  const base = {
    userId: recipient.userId,
    eventType: event.eventType,
    channel,
    payload: event.payload,
    dedupeKey: dedupeKey(event.eventType, event.payload, recipient, channel),
    attempts: 0,
    lastError: null,
    readAt: null,
    createdAt: at,
  };
  let rendered;
  try {
    if (!template) throw new TemplateError('şablon bulunamadı');
    rendered = renderTemplate(template, { ...shared, recipientName: recipient.fullName ?? 'değerli kullanıcımız' });
  } catch (err) {
    if (!(err instanceof TemplateError)) throw err;
    log.error({ channel, err: err.message }, 'şablon kullanılamadı, kayıt failed');
    return { ...base, status: 'failed', sentAt: null, nextAttemptAt: null, lastError: `şablon: ${err.message}` };
  }
  const { title, body } = rendered;
  if (channel === 'in_app') return { ...base, title, body, status: 'sent', sentAt: at, nextAttemptAt: null };
  // İlk deneme hemen yapılır; nextAttemptAt o deneme sürerken zamanlayıcının kaydı almaması
  // için +1 dk'ya kurulur (deneme başarısız olursa yine +1 dk'ya yazılır).
  return { ...base, title, body, status: 'queued', sentAt: null, nextAttemptAt: new Date(at.getTime() + RETRY_DELAYS_MS[0]) };
}

/**
 * @param {object} deps
 * @param {ReturnType<import('./repository.js').createRepository>} deps.repository
 * @param {ReturnType<import('./delivery.js').createDelivery>} deps.delivery
 * @param {import('pino').Logger} deps.logger
 * @param {{frontendBaseUrl: string}} deps.config
 * @param {() => Date} [deps.now]
 */
export function createNotifier({ repository, delivery, logger, config, now = () => new Date() }) {
  /**
   * @param {{eventType: string, userId: string, payload: object}} event
   * @param {{requestId?: string}} [context]
   * @returns {Promise<{notificationIds: string[], recipientCount: number, deliver: () => Promise<void>}>}
   */
  async function handleEvent(event, { requestId } = {}) {
    // Şablonlar her olayda yeniden okunur: mongosh ile yapılan değişiklik bir sonraki olayda görünür.
    const templates = new Map();
    const template = async (channel) => {
      if (!templates.has(channel)) templates.set(channel, await repository.findTemplate(event.eventType, channel));
      return templates.get(channel);
    };
    const log = logger.child({ requestId, eventType: event.eventType });
    const at = now();
    const recipients = await resolveRecipients(event, repository);
    const shared = await eventVariables(event, repository, config, at);

    const notificationIds = [];
    const toSend = [];
    let recipientCount = 0;

    for (const recipient of recipients) {
      let delivered = false;
      for (const channel of recipient.channels) {
        const doc = channelRecord({ event, recipient, channel, shared, at, template: await template(channel), log });
        const { id, inserted, status } = await repository.insertNotificationOnce(doc);
        notificationIds.push(id);
        // Sayım saklanan kaydın durumuna göre yapılır: aynı olay tekrar geldiğinde dedupe eski
        // kaydı korur (ör. şablon eksikken yazılmış `failed`), yeni üretilen belge değil o geçerlidir.
        if (status !== 'failed') delivered = true;
        if (inserted && doc.status === 'queued') toSend.push(id);
        if (!inserted) log.info({ channel, notificationId: id }, 'aynı olay daha önce işlenmiş, kayıt yeniden yazılmadı');
      }
      if (delivered) recipientCount += 1;
    }

    log.info({ recipients: recipients.length, recipientCount, notificationIds }, 'bildirim kayıtları yazıldı');

    async function deliver() {
      for (const id of toSend) {
        const notification = await repository.findNotification(id);
        if (notification?.status === 'queued') await delivery.attempt(notification, { requestId });
      }
    }
    return { notificationIds, recipientCount, deliver };
  }

  return { handleEvent };
}

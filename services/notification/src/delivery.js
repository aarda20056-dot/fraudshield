// E-posta gönderimi ve yeniden deneme (sözleşme §4). Ayrı kuyruk yok: durum kaydın üstündedir
// (status, attempts, nextAttemptAt, lastError).
//
//   1. deneme  kayıt yazılır yazılmaz            başarısızsa attempts 1, nextAttemptAt +1 dk
//   2. deneme  zamanlayıcı, nextAttemptAt geçince başarısızsa attempts 2, nextAttemptAt +5 dk
//   3. deneme  zamanlayıcı                        başarısızsa status failed, lastError saklanır
//
// Zamanlayıcı bir kaydı denemeden önce nextAttemptAt'i LEASE_MS ileri iterek kilitler; aynı kayıt
// iki turda ya da ilk deneme sürerken birden gönderilmez.
import { buildEmailHtml } from './templates.js';

export const MAX_ATTEMPTS = 3;
export const RETRY_DELAYS_MS = [60_000, 5 * 60_000];
export const LEASE_MS = 2 * 60_000;
const MAX_PER_ROUND = 50;

const shortError = (err) => String(err?.code ? `${err.code}: ${err.message}` : (err?.message ?? err)).slice(0, 300);

/**
 * @param {object} deps
 * @param {ReturnType<import('./repository.js').createRepository>} deps.repository
 * @param {{sendMail: (mail: object) => Promise<{messageId?: string}>}} deps.transport
 * @param {import('pino').Logger} deps.logger
 * @param {{mailFrom: string, frontendBaseUrl: string, retryIntervalMs: number}} deps.config
 * @param {() => Date} [deps.now]
 */
export function createDelivery({ repository, transport, logger, config, now = () => new Date() }) {
  async function recipientAddress(notification) {
    if (!notification.userId) return notification.payload?.email ?? null;
    const user = await repository.findUserById(notification.userId);
    return user?.email ?? null;
  }

  /** Bir queued e-posta kaydını bir kez göndermeyi dener ve sonucu kayda yazar. */
  async function attempt(notification, { requestId } = {}) {
    const log = logger.child({ requestId, notificationId: notification.id, eventType: notification.eventType });
    const attempts = (notification.attempts ?? 0) + 1;
    let address;
    try {
      address = await recipientAddress(notification);
      if (!address) throw new Error('alıcının e-posta adresi bulunamadı');
      const info = await transport.sendMail({
        from: config.mailFrom,
        to: address,
        subject: notification.title,
        text: notification.body,
        html: buildEmailHtml(notification.body, config.frontendBaseUrl),
      });
      await repository.recordAttempt(notification.id, {
        status: 'sent', attempts, sentAt: now(), nextAttemptAt: null, lastError: null,
      });
      log.info({ attempts, smtpMessageId: info?.messageId }, 'e-posta gönderildi');
      return 'sent';
    } catch (err) {
      const lastError = shortError(err);
      // Adres yoksa yeniden denemek bir şey değiştirmez.
      const final = attempts >= MAX_ATTEMPTS || !address;
      const fields = final
        ? { status: 'failed', attempts, nextAttemptAt: null, lastError }
        : { attempts, nextAttemptAt: new Date(now().getTime() + RETRY_DELAYS_MS[attempts - 1]), lastError };
      await repository.recordAttempt(notification.id, fields);
      (final ? log.error : log.warn).call(log, { attempts, err: lastError, nextAttemptAt: fields.nextAttemptAt }, final ? 'e-posta gönderilemedi, kayıt failed' : 'e-posta gönderilemedi, yeniden denenecek');
      return final ? 'failed' : 'queued';
    }
  }

  let running = false;

  /** Zamanı gelen queued kayıtları dener. Önceki tur bitmeden yenisi başlamaz. */
  async function runDueRetries() {
    if (running) return 0;
    running = true;
    let count = 0;
    try {
      while (count < MAX_PER_ROUND) {
        const at = now();
        const due = await repository.claimDueEmail(at, new Date(at.getTime() + LEASE_MS));
        if (!due) break;
        count += 1;
        await attempt(due);
      }
    } catch (err) {
      logger.error({ err: shortError(err) }, 'yeniden deneme turu yarıda kaldı');
    } finally {
      running = false;
    }
    return count;
  }

  let timer = null;
  return {
    attempt,
    runDueRetries,
    start() {
      timer = setInterval(runDueRetries, config.retryIntervalMs);
      timer.unref();
    },
    stop() {
      clearInterval(timer);
      timer = null;
    },
  };
}

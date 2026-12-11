import express from 'express';
import { validateNotificationRequest } from './events.js';
import { buildStubMail, createTransport } from './mailer.js';
import { logger as defaultLogger } from './logger.js';

// K3-03 (iskelet): sözleşmedeki biçimde sabit yanıt. Kayıt ve alıcı çözümleme K3-06'da.
export const STUB_NOTIFICATION_ID = '6650a0000000000000000141';

const errorBody = (code, message, details, requestId) => ({ code, message, details, requestId: requestId ?? null });

export function createApp({ logger = defaultLogger, transport = createTransport() } = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'notification' });
  });

  app.post('/internal/notifications', (req, res) => {
    const requestId = req.get('x-request-id');
    const issues = validateNotificationRequest(req.body);
    if (issues.length > 0) {
      logger.warn({ requestId, issues }, 'geçersiz bildirim isteği');
      res.status(400).json(errorBody('VALIDATION_ERROR', 'İstek doğrulanamadı.', { issues }, requestId));
      return;
    }

    const { eventType, userId, payload } = req.body;
    // Payload mesaj metni taşımaz; kimlikler ve risk özeti loglanabilir. Davet token'ı loglanmaz.
    const loggablePayload = { ...payload };
    delete loggablePayload.token;
    logger.info({ requestId, eventType, userId, payload: loggablePayload }, 'bildirim isteği alındı');

    // Yanıt e-posta gönderimini beklemez (sözleşme §1): gönderim arkada sürer, hatası yalnızca loglanır.
    transport
      .sendMail(buildStubMail(eventType))
      .then((info) => logger.info({ requestId, eventType, smtpMessageId: info.messageId }, 'deneme e-postası gönderildi'))
      .catch((err) => logger.error({ requestId, eventType, err: err.message }, 'deneme e-postası gönderilemedi'));

    res.status(202).json({ notificationIds: [STUB_NOTIFICATION_ID], recipientCount: 1 });
  });

  // Bozuk JSON ve beklenmeyen hatalar da ortak hata gövdesiyle döner.
  app.use((err, req, res, _next) => {
    const requestId = req.get('x-request-id');
    if (err.type === 'entity.parse.failed') {
      res
        .status(400)
        .json(errorBody('VALIDATION_ERROR', 'İstek doğrulanamadı.', { issues: [{ path: '', message: 'gövde geçerli JSON değil' }] }, requestId));
      return;
    }
    if (err.type === 'entity.too.large') {
      res
        .status(400)
        .json(errorBody('VALIDATION_ERROR', 'İstek doğrulanamadı.', { issues: [{ path: '', message: 'gövde çok büyük' }] }, requestId));
      return;
    }
    logger.error({ requestId, err }, 'beklenmeyen hata');
    res.status(500).json(errorBody('INTERNAL_ERROR', 'Beklenmeyen bir hata oluştu.', null, requestId));
  });

  return { app };
}

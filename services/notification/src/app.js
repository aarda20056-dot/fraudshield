import express from 'express';
import { isObjectId, validateNotificationRequest, validateUserIdBody } from './events.js';
import { logger as defaultLogger } from './logger.js';

const errorBody = (code, message, details, requestId) => ({ code, message, details, requestId: requestId ?? null });
const validationError = (res, issues, requestId) =>
  res.status(400).json(errorBody('VALIDATION_ERROR', 'İstek doğrulanamadı.', { issues }, requestId));

/**
 * @param {object} deps
 * @param {ReturnType<import('./notifier.js').createNotifier>} deps.notifier
 * @param {ReturnType<import('./repository.js').createRepository>} deps.repository
 * @param {import('pino').Logger} [deps.logger]
 * @param {() => Date} [deps.now]
 */
export function createApp({ notifier, repository, logger = defaultLogger, now = () => new Date() }) {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '100kb' }));
  app.use((req, _res, next) => {
    req.requestId = req.get('x-request-id');
    next();
  });

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'notification' });
  });

  // Sözleşme §1: alıcıları servis bulur, kayıtları yazar, 202 döner; e-posta yanıtı beklemez.
  app.post('/internal/notifications', async (req, res) => {
    const { requestId } = req;
    const issues = validateNotificationRequest(req.body);
    if (issues.length > 0) {
      logger.warn({ requestId, issues }, 'geçersiz bildirim isteği');
      validationError(res, issues, requestId);
      return;
    }

    const { eventType, userId, payload } = req.body;
    // Payload mesaj metni taşımaz; kimlikler ve risk özeti loglanabilir. Davet token'ı loglanmaz.
    const loggablePayload = { ...payload };
    delete loggablePayload.token;
    logger.info({ requestId, eventType, userId, payload: loggablePayload }, 'bildirim isteği alındı');

    const result = await notifier.handleEvent({ eventType, userId, payload }, { requestId });
    res.status(202).json({ notificationIds: result.notificationIds, recipientCount: result.recipientCount });
    result.deliver().catch((err) => logger.error({ requestId, err: err.message }, 'e-posta gönderimi başlatılamadı'));
  });

  // Sözleşme §5: yalnızca alıcının in_app kaydında readAt yazılır; başkasının kaydı 404.
  app.patch('/internal/notifications/:id/read', async (req, res) => {
    const { requestId } = req;
    const issues = validateUserIdBody(req.body);
    if (!isObjectId(req.params.id)) issues.unshift({ path: 'id', message: '24 karakterlik onaltılık kimlik olmalı' });
    if (issues.length > 0) {
      validationError(res, issues, requestId);
      return;
    }
    const result = await repository.markRead(req.params.id, req.body.userId, now());
    if (!result) {
      logger.info({ requestId, notificationId: req.params.id, userId: req.body.userId }, 'okundu: kayıt bulunamadı');
      res.status(404).json(errorBody('NOT_FOUND', 'Bildirim bulunamadı.', null, requestId));
      return;
    }
    logger.info({ requestId, notificationId: result.id, userId: req.body.userId }, 'bildirim okundu');
    res.json({ id: result.id, readAt: result.readAt.toISOString() });
  });

  app.post('/internal/notifications/read-all', async (req, res) => {
    const { requestId } = req;
    const issues = validateUserIdBody(req.body);
    if (issues.length > 0) {
      validationError(res, issues, requestId);
      return;
    }
    const updatedCount = await repository.markAllRead(req.body.userId, now());
    logger.info({ requestId, userId: req.body.userId, updatedCount }, 'bütün bildirimler okundu');
    res.json({ updatedCount });
  });

  // Bozuk JSON ve beklenmeyen hatalar da ortak hata gövdesiyle döner.
  app.use((err, req, res, _next) => {
    const { requestId } = req;
    if (err.type === 'entity.parse.failed') {
      validationError(res, [{ path: '', message: 'gövde geçerli JSON değil' }], requestId);
      return;
    }
    if (err.type === 'entity.too.large') {
      validationError(res, [{ path: '', message: 'gövde çok büyük' }], requestId);
      return;
    }
    logger.error({ requestId, err }, 'beklenmeyen hata');
    res.status(500).json(errorBody('INTERNAL_ERROR', 'Beklenmeyen bir hata oluştu.', null, requestId));
  });

  return { app };
}

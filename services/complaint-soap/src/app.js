import { readFileSync } from 'node:fs';
import express from 'express';
import soap from 'soap';
import { config } from './config.js';
import { logger as defaultLogger } from './logger.js';
import { createComplaintService } from './service.js';

const LOGGED_TEXT_CHARS = 40;

/** Zarftaki messageText içeriğini kısaltır; mesaj metni loga tam yazılmaz. */
export function redactEnvelope(xml) {
  if (typeof xml !== 'string') return xml;
  return xml.replace(/(<(?:[\w-]+:)?messageText>)([^<]*)(<\/)/g, (_m, open, body, close) => {
    const chars = [...body];
    const shown = chars.length > LOGGED_TEXT_CHARS ? `${chars.slice(0, LOGGED_TEXT_CHARS).join('')}… (${chars.length} karakter)` : body;
    return `${open}${shown}${close}`;
  });
}

/**
 * Express uygulamasını ve üstündeki SOAP sunucusunu kurar.
 *
 * Dikkat: bu uygulamaya genel bir gövde ayrıştırıcı (express.json, express.text) EKLENMEZ.
 * soap paketi /complaint isteğinin gövdesini akıştan ham olarak kendisi okur; önüne ayrıştırıcı
 * girerse akış tüketilir ve istek yanıtsız kalır. İleride JSON gövdeli bir uç gerekirse ayrıştırıcı
 * yalnızca o rotaya bağlanır.
 *
 * @param {object} deps
 * @param {ReturnType<import('./repository.js').createComplaintRepository>} deps.repository
 * @param {() => Promise<void>} [deps.checkDatabase] /health için; hata fırlatırsa 503 döner.
 */
export function createApp({
  logger = defaultLogger,
  wsdlPath = config.wsdlPath,
  repository,
  checkDatabase = async () => {},
  now,
} = {}) {
  if (!repository) throw new Error('createApp: repository gerekli');
  const app = express();
  app.disable('x-powered-by');

  app.get('/health', async (_req, res) => {
    try {
      await checkDatabase();
      res.json({ status: 'ok', service: 'complaint-soap', mongo: 'up' });
    } catch (err) {
      logger.warn({ err: err.message }, 'sağlık denetimi: veritabanına ulaşılamıyor');
      res.status(503).json({ status: 'degraded', service: 'complaint-soap', mongo: 'down' });
    }
  });

  // WSDL gerçek sözleşme dosyasından okunur; servis kendi kopyasını tutmaz.
  const wsdlXml = readFileSync(wsdlPath, 'utf8');
  const soapServer = soap.listen(app, {
    path: config.soapPath,
    services: createComplaintService({ logger, repository, ...(now && { now }) }),
    xml: wsdlXml,
  });

  // Ham zarf yalnızca debug düzeyinde ve messageText kısaltılmış olarak yazılır.
  soapServer.log = (type, data) => {
    if ((type === 'received' || type === 'replied') && logger.isLevelEnabled('debug')) {
      logger.debug({ type, envelope: redactEnvelope(data) }, 'soap zarfı');
    }
  };

  return { app, soapServer };
}

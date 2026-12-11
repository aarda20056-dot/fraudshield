import { readFileSync } from 'node:fs';
import express from 'express';
import soap from 'soap';
import { config } from './config.js';
import { logger as defaultLogger } from './logger.js';
import { createComplaintService } from './service.js';

/**
 * Express uygulamasını ve üstündeki SOAP sunucusunu kurar.
 *
 * Dikkat: bu uygulamaya genel bir gövde ayrıştırıcı (express.json, express.text) EKLENMEZ.
 * soap paketi /complaint isteğinin gövdesini akıştan ham olarak kendisi okur; önüne ayrıştırıcı
 * girerse akış tüketilir ve istek yanıtsız kalır. İleride JSON gövdeli bir uç gerekirse ayrıştırıcı
 * yalnızca o rotaya bağlanır.
 */
export function createApp({ logger = defaultLogger, wsdlPath = config.wsdlPath } = {}) {
  const app = express();
  app.disable('x-powered-by');

  app.get('/health', (_req, res) => {
    res.json({ status: 'ok', service: 'complaint-soap' });
  });

  // WSDL gerçek sözleşme dosyasından okunur; servis kendi kopyasını tutmaz.
  const wsdlXml = readFileSync(wsdlPath, 'utf8');
  const soapServer = soap.listen(app, {
    path: config.soapPath,
    services: createComplaintService({ logger }),
    xml: wsdlXml,
  });

  // Ham zarf yalnızca debug düzeyinde yazılır (mesaj metni içerir).
  soapServer.log = (type, data) => {
    if (type === 'received' || type === 'replied') logger.debug({ type, envelope: data }, 'soap zarfı');
  };

  return { app, soapServer };
}

// Ortam değişkenleri tek yerde okunur. Compose yalnızca bu servisin değişkenlerini verir.
import { fileURLToPath } from 'node:url';

const defaultWsdlPath = fileURLToPath(new URL('../../../contracts/wsdl/complaint.wsdl', import.meta.url));

function positiveNumber(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) throw new Error(`${name} pozitif bir sayı olmalı: ${raw}`);
  return value;
}

export const config = {
  port: Number(process.env.PORT ?? 8001),
  // Konteynerde 0.0.0.0 dinlenir; localhost dinlenirse compose ağından ulaşılamaz.
  host: process.env.HOST ?? '0.0.0.0',
  wsdlPath: process.env.WSDL_PATH ?? defaultWsdlPath,
  soapPath: '/complaint',
  logLevel: process.env.LOG_LEVEL ?? 'info',
  // Kurum tarafı yalnızca fraudshield veritabanındaki institution_complaints koleksiyonunu kullanır.
  // Kullanıcı complaint_soap_rw; adres .env'deki MONGO_URI_COMPLAINT_SOAP değeridir.
  mongoUri: process.env.MONGO_URI ?? '',
  // Kayıt bu kadar saniye aynı durumda kalınca bir adım ilerler: RECEIVED → IN_REVIEW → RESOLVED.
  statusStepSeconds: positiveNumber('STATUS_STEP_SECONDS', 60),
};

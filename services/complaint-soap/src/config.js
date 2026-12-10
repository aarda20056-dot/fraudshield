// Ortam değişkenleri tek yerde okunur. Compose yalnızca bu servisin değişkenlerini verir.
import { fileURLToPath } from 'node:url';

const defaultWsdlPath = fileURLToPath(new URL('../../../contracts/wsdl/complaint.wsdl', import.meta.url));

export const config = {
  port: Number(process.env.PORT ?? 8001),
  // Konteynerde 0.0.0.0 dinlenir; localhost dinlenirse compose ağından ulaşılamaz.
  host: process.env.HOST ?? '0.0.0.0',
  wsdlPath: process.env.WSDL_PATH ?? defaultWsdlPath,
  soapPath: '/complaint',
  logLevel: process.env.LOG_LEVEL ?? 'info',
};

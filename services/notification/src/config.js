// Ortam değişkenleri tek yerde okunur. Compose yalnızca bu servisin değişkenlerini verir.
/** Sondaki '/' karakterlerini atar (regex'siz: uzun girdide geri izleme yok). */
function withoutTrailingSlashes(url) {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end -= 1;
  return url.slice(0, end);
}

export const config = {
  port: Number(process.env.PORT ?? 3002),
  // Konteynerde 0.0.0.0 dinlenir; localhost dinlenirse compose ağından ulaşılamaz.
  host: process.env.HOST ?? '0.0.0.0',
  logLevel: process.env.LOG_LEVEL ?? 'info',
  // notification_rw kullanıcısıyla fraudshield veritabanı (.env içindeki MONGO_URI_NOTIFICATION).
  mongoUri: process.env.MONGO_URI,
  smtp: {
    // Compose ağında "mailpit"; servisi ana makinede çalıştırırken SMTP_HOST=localhost verin.
    host: process.env.SMTP_HOST ?? 'mailpit',
    port: Number(process.env.SMTP_PORT ?? 1025),
  },
  mailFrom: process.env.MAIL_FROM ?? 'Dolandırıcılık Kalkanı <no-reply@fraudshield.local>',
  // Şablonlardaki appUrl ve davet bağlantısının (inviteUrl) tabanı.
  frontendBaseUrl: withoutTrailingSlashes(process.env.FRONTEND_BASE_URL ?? 'http://localhost:5173'),
  // Zamanı gelen queued e-postaları yeniden deneyen turun aralığı (sözleşme §4: 30 sn).
  retryIntervalMs: Number(process.env.RETRY_INTERVAL_MS ?? 30_000),
};

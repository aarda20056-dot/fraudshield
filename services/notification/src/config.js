// Ortam değişkenleri tek yerde okunur. Compose yalnızca bu servisin değişkenlerini verir.
export const config = {
  port: Number(process.env.PORT ?? 3002),
  // Konteynerde 0.0.0.0 dinlenir; localhost dinlenirse compose ağından ulaşılamaz.
  host: process.env.HOST ?? '0.0.0.0',
  logLevel: process.env.LOG_LEVEL ?? 'info',
  smtp: {
    // Compose ağında "mailpit"; servisi ana makinede çalıştırırken SMTP_HOST=localhost verin.
    host: process.env.SMTP_HOST ?? 'mailpit',
    port: Number(process.env.SMTP_PORT ?? 1025),
  },
  mailFrom: process.env.MAIL_FROM ?? 'Dolandırıcılık Kalkanı <no-reply@fraudshield.local>',
  frontendBaseUrl: process.env.FRONTEND_BASE_URL ?? 'http://localhost:5173',
};

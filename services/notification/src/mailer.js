import nodemailer from 'nodemailer';
import { config } from './config.js';

export function createTransport() {
  // Mailpit kimlik doğrulama ve TLS istemez. Zaman aşımları kısa tutulur ki SMTP kapalıyken
  // gönderim uzun süre asılı kalmasın.
  return nodemailer.createTransport({
    host: config.smtp.host,
    port: config.smtp.port,
    secure: false,
    ignoreTLS: true,
    connectionTimeout: 5000,
    greetingTimeout: 5000,
    socketTimeout: 10000,
  });
}

// K3-03 (iskelet): sabit metinli deneme e-postası. Gerçek alıcı, şablon ve yeniden deneme K3-06'da.
export const STUB_RECIPIENT = 'deneme.alici@fraudshield.local';

export function buildStubMail(eventType) {
  const subject = `Dolandırıcılık Kalkanı deneme bildirimi: ${eventType} (şüpheli mesaj uyarısı)`;
  const lines = [
    'Merhaba,',
    'Bu, bildirim servisinin iskelet aşamasında gönderdiği sabit metinli deneme e-postasıdır.',
    `Olay türü: ${eventType}`,
    'Türkçe karakter denemesi: ç ğ ı İ ö ş ü Ç Ğ Ö Ş Ü',
  ];
  return {
    from: config.mailFrom,
    to: STUB_RECIPIENT,
    subject,
    text: lines.join('\n'),
    html: lines.map((line) => `<p>${line}</p>`).join('\n'),
  };
}

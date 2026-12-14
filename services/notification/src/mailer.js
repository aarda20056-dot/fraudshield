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

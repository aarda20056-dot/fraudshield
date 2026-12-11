// complaintNo üretimi: CMP-<yıl>-<8 karakter>, karakterler A-Z ve 0-9.
// Numara belge sayarak verilmez (eşzamanlı isteklerde çakışır); rastgele üretilir ve
// benzersizliği complaintNo_1 indeksi korur. Çakışmada servis yeni numara üretir.
import { randomInt } from 'node:crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';
export const COMPLAINT_NO_PATTERN = /^CMP-\d{4}-[A-Z0-9]{8}$/;

/**
 * @param {Date} now Yıl bu tarihin UTC yılından alınır.
 * @param {(max: number) => number} [random] Testte sabit dizi vermek için.
 */
export function generateComplaintNo(now, random = randomInt) {
  let suffix = '';
  for (let i = 0; i < 8; i += 1) suffix += ALPHABET[random(ALPHABET.length)];
  return `CMP-${now.getUTCFullYear()}-${suffix}`;
}

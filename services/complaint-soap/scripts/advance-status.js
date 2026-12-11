#!/usr/bin/env node
// Elle ilerletme: demo ve testler zamanlayıcıyı beklemeden durumu değiştirir.
//
//   node scripts/advance-status.js <complaintNo>            bir sonraki duruma
//   node scripts/advance-status.js <complaintNo> REJECTED   verilen duruma (geri gidilemez)
//
// Konteynerde:  docker compose exec complaint-soap node scripts/advance-status.js CMP-2026-XXXXXXXX
// MONGO_URI ortam değişkeninden okunur (compose bunu .env'deki MONGO_URI_COMPLAINT_SOAP ile verir).
import { config } from '../src/config.js';
import { connectDatabase } from '../src/db.js';
import { createComplaintRepository } from '../src/repository.js';
import { planTransition } from '../src/status.js';
import { toXsdDateTime } from '../src/service.js';

const [complaintNo, requested] = process.argv.slice(2);
if (!complaintNo) {
  console.error('Kullanım: node scripts/advance-status.js <complaintNo> [RECEIVED|IN_REVIEW|RESOLVED|REJECTED]');
  process.exit(2);
}

const { client, collection } = await connectDatabase(config.mongoUri);
let exitCode = 0;
try {
  const repository = createComplaintRepository(collection);
  const current = await repository.findByComplaintNo(complaintNo);
  if (!current) {
    console.error(`İhbar bulunamadı: ${complaintNo}`);
    exitCode = 1;
  } else {
    const plan = planTransition(current.status, requested?.toUpperCase());
    if ('error' in plan) {
      console.error(`Değiştirilmedi: ${plan.error}`);
      exitCode = 1;
    } else {
      const updated = await repository.setStatus(complaintNo, current.status, plan.to, new Date());
      if (!updated) {
        console.error('Değiştirilmedi: kayıt bu arada başka bir yerden güncellendi, yeniden deneyin');
        exitCode = 1;
      } else {
        console.log(`${complaintNo}: ${current.status} → ${updated.status} (${toXsdDateTime(updated.updatedAt)})`);
      }
    }
  }
} finally {
  await client.close();
}
process.exit(exitCode);

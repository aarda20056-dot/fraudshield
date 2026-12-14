#!/usr/bin/env node
// Uçtan uca koşudan önce yığının hazır olmasını bekler.
//
//   node tests/e2e/wait-for-stack.mjs          açık yığını bekler (compose'a dokunmaz)
//   node tests/e2e/wait-for-stack.mjs --up     önce depo kökünde `docker compose up -d --wait` çalıştırır
//
// Hazır: gateway GET /health 200 dönüyor ve services.mongo "up". Diğer
// servislerin durumu yazdırılır; eksik servise bağlı senaryolar kendileri atlanır.
// Süre: E2E_WAIT_TIMEOUT_MS (varsayılan 180000).
/* eslint-disable no-console */
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { GATEWAY_URL } from './lib/config.mjs';
import { health } from './lib/http.mjs';
import { mailpitVersion } from './lib/mailpit.mjs';
import { pollUntil } from './lib/poll.mjs';

// Gateway ve Mailpit'ten gelen değerler log satırına girmeden önce satır sonu ve
// denetim karakterlerinden arındırılır (log enjeksiyonu).
// eslint-disable-next-line no-control-regex
const clean = (value) => String(value).replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 500);

const timeoutMs = Number.parseInt(process.env.E2E_WAIT_TIMEOUT_MS ?? '', 10) || 180_000;

if (process.argv.includes('--up')) {
  const root = fileURLToPath(new URL('../../', import.meta.url));
  console.log('docker compose up -d --wait (depo kökü, .env gerekir)');
  const result = spawnSync('docker', ['compose', 'up', '-d', '--wait'], { cwd: root, stdio: 'inherit' });
  if (result.status !== 0) process.exit(result.status ?? 1);
}

console.log(`Gateway bekleniyor: ${new URL('/health', GATEWAY_URL)}`);
try {
  const body = await pollUntil(
    async () => {
      const response = await health();
      return response.status === 200 && response.body?.services?.mongo === 'up' ? response.body : null;
    },
    { timeoutMs, intervalMs: 1_000, what: 'gateway GET /health hazır' },
  );
  console.log(clean(`Gateway hazır: status=${body.status} modes=${JSON.stringify(body.modes)} services=${JSON.stringify(body.services)}`));
  console.log(clean(`Mailpit: ${(await mailpitVersion()) ?? 'ulaşılamıyor'}`));
} catch (error) {
  console.error(clean(error.message));
  process.exit(1);
}

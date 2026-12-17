/* eslint-disable no-console */
// K3-11: alt servis kapalıyken gateway'in canlı yanıtları (protocol-comparison.md §5.2).
//
// Kullanım (depo kökünden, `npm ci` sonrası, compose yığını ayaktayken):
//   node docs/protocol-comparison/capture-unavailable.mjs
//
//   complaint-soap durdurulur  POST /api/v1/complaints        -> 502 COMPLAINT_SERVICE_UNAVAILABLE, ihbar failed
//   complaint-soap açılır      aynı messageId ile yeniden     -> 200, ihbar received
//   ml-service durdurulur      POST /api/v1/messages/analyze  -> 503 ML_UNAVAILABLE, mesaj kaydı yok
//   ml-service açılır          aynı istek                     -> 200
//
// DİKKAT: iki konteyneri kısa süre durdurur; yığını başkası kullanırken koşmayın. Hata olsa da ikisi geri açılır.
// Hedef denetimi: konteynerleri durdurmadan önce GATEWAY_URL'in yerel makinede (localhost, 127.0.0.1, ::1) ve
// durdurulacak yığının gateway konteynerinin yayımladığı portta olduğu doğrulanır. Böylece API başka bir yığına
// giderken yerel konteynerler durdurulmaz. Compose projesi COMPOSE_PROJECT_NAME ile seçilir (varsayılan fraudshield).
// Her koşu geçici bir kullanıcı (bkz. lib.mjs), iki mesaj ve bir ihbar bırakır; belirteç çıktıya yazılmaz.
// Beklenmeyen sonuçta hiçbir dosya yazılmaz, çıkış kodu 1 olur.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';
import { GATEWAY_URL, loginTemporaryUser, machineInfo, writeOut } from './lib.mjs';

function must(ok, text) {
  if (!ok) throw new Error(text);
}

// PATH'te aranmaz; yalnız bilinen kurulum yolları (Linux, Docker Desktop macOS ve Windows).
const docker = [
  '/usr/bin/docker',
  '/usr/local/bin/docker',
  String.raw`C:\Program Files\Docker\Docker\resources\bin\docker.exe`,
].find((path) => existsSync(path));
const PROJECT = process.env.COMPOSE_PROJECT_NAME ?? 'fraudshield';
must(/^[a-z0-9][a-z0-9_-]*$/.test(PROJECT), 'COMPOSE_PROJECT_NAME geçersiz');
const containerName = (service) => `${PROJECT}-${service}-1`;
const container = (action, service) => execFileSync(docker, [action, containerName(service)], { stdio: 'ignore' });

// API hedefi ile durdurulacak yığın aynı mı: GATEWAY_URL yerel olmalı ve portu, bu projenin gateway
// konteynerinin 8080/tcp için yayımladığı portla aynı olmalı.
function assertSameLocalStack() {
  const url = new URL(GATEWAY_URL);
  must(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname), 'GATEWAY_URL yerel değil; bu betik yalnız yerel test yığınında koşar');
  const port = url.port || (url.protocol === 'https:' ? '443' : '80');
  let published;
  try {
    published = execFileSync(docker, ['port', containerName('gateway'), '8080/tcp'], { encoding: 'utf8' });
  } catch {
    throw new Error(`${containerName('gateway')} bulunamadı ya da 8080/tcp yayımlanmamış`);
  }
  const ports = published.split(/\r?\n/).map((line) => line.trim().split(':').pop()).filter(Boolean);
  must(ports.includes(port), `GATEWAY_URL portu (${port}) ${containerName('gateway')} konteynerinin yayımladığı portla eşleşmiyor`);
}

const health = async () => (await fetch(`${GATEWAY_URL}/health`)).json();

async function start(service, key) {
  container('start', service);
  for (let i = 0; i < 60; i += 1) {
    if ((await health()).services[key] === 'up') return;
    await sleep(1000);
  }
  throw new Error(`${service} 60 sn içinde ayağa kalkmadı`);
}

must(docker, 'docker bilinen kurulum yollarında bulunamadı (betiğin başındaki liste)');
assertSameLocalStack();
const before = await health();
must(before.services.complaintSoap === 'up' && before.services.mlService === 'up', 'başlamadan önce complaint-soap ve ml-service ayakta olmalı');

const token = await loginTemporaryUser();
async function call(method, path, body) {
  const startedAt = performance.now();
  const res = await fetch(`${GATEWAY_URL}/api/v1${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body && { 'Content-Type': 'application/json' }) },
    ...(body && { body: JSON.stringify(body) }),
  });
  return {
    request: `${method} /api/v1${path}${body ? `  ${JSON.stringify(body)}` : ''}`,
    status: res.status,
    durationMs: Math.round(performance.now() - startedAt),
    headers: { 'content-type': res.headers.get('content-type'), 'x-request-id': res.headers.get('x-request-id') },
    body: await res.json(),
  };
}

const text = { text: 'Sayın müşterimiz, hesabınız askıya alınmıştır. Şifrenizi giriniz. Acil!', channel: 'sms', sender: '+905550000123' };
const statuses = (complaint) => complaint.statusHistory.map(({ status, note }) => ({ status, note: note ?? null }));
const meta = { takenAt: machineInfo().takenAt, modes: before.modes };

// --- complaint-soap kapalı
const message = await call('POST', '/messages/analyze', text);
must(message.status === 200, `hazırlık analizi HTTP ${message.status}`);
const complaintBody = { messageId: message.body.id };
let soapDown;
let failed;
try {
  container('stop', 'complaint-soap');
  soapDown = await call('POST', '/complaints', complaintBody);
  must(soapDown.status === 502 && soapDown.body.code === 'COMPLAINT_SERVICE_UNAVAILABLE', `502 beklenirken: ${JSON.stringify(soapDown)}`);
  failed = (await call('GET', `/complaints/${soapDown.body.details.complaintId}`)).body;
  must(failed.status === 'failed', `ihbar failed beklenirken ${failed.status}`);
} finally {
  await start('complaint-soap', 'complaintSoap');
}
const retried = await call('POST', '/complaints', complaintBody);
must(retried.status === 200 && retried.body.status === 'received', `yeniden deneme: ${JSON.stringify(retried)}`);
must(retried.body.id === failed.id, 'yeniden deneme başka bir ihbar kaydı açtı');
const recovered = (await call('GET', `/complaints/${failed.id}`)).body;

// --- ml-service kapalı
const countBefore = (await call('GET', '/messages')).body.total;
let mlDown;
let countAfter;
try {
  container('stop', 'ml-service');
  mlDown = await call('POST', '/messages/analyze', text);
  must(mlDown.status === 503 && mlDown.body.code === 'ML_UNAVAILABLE', `503 beklenirken: ${JSON.stringify(mlDown)}`);
  countAfter = (await call('GET', '/messages')).body.total;
  must(Number.isInteger(countBefore) && countAfter === countBefore, `mesaj sayısı değişti: ${countBefore} -> ${countAfter}`);
} finally {
  await start('ml-service', 'mlService');
}
const mlBack = await call('POST', '/messages/analyze', text);
must(mlBack.status === 200, `ml-service açıldıktan sonra analiz HTTP ${mlBack.status}`);

writeOut('errors/rest-502-complaint-service-unavailable.json', `${JSON.stringify({
  ...meta,
  stopped: 'complaint-soap',
  ...soapDown,
  complaintAfterFailure: { id: failed.id, status: failed.status, statusHistory: statuses(failed) },
  retryAfterRestart: { request: retried.request, status: retried.status, complaintStatus: retried.body.status, sameComplaint: true, statusHistory: statuses(recovered) },
}, null, 2)}\n`);
writeOut('errors/rest-503-ml-unavailable.json', `${JSON.stringify({
  ...meta,
  stopped: 'ml-service',
  ...mlDown,
  userMessageCount: { before: countBefore, after: countAfter },
  retryAfterRestart: { status: mlBack.status },
}, null, 2)}\n`);
// Yalnız doğrulanmış değerler basılır: durumlar yukarıda sabitlerle karşılaştırıldı, sayılar Number'a çevrilir.
const ms = (n) => (Number.isFinite(n) ? Math.round(n) : 0);
console.log(`502: ${ms(soapDown.durationMs)} ms, ihbar failed -> received; 503: ${ms(mlDown.durationMs)} ms, mesaj sayısı ${ms(countBefore)} -> ${ms(countAfter)}`);

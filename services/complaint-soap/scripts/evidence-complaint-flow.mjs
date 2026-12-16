// K3-10 kanıtı: gerçek bir ihbarın gateway → complaint-soap yolu, aynı requestId ile eşleşen loglar ve
// elle ilerletmeden sonra gateway'deki statusHistory[] değişimi.
//
// Depo kökünden, compose yığını ayaktayken. Varsayılan adım süresi (60 sn) kullanılmalı; daha kısa değerde
// zamanlayıcı, eşitleme turu gelmeden durumu ilerletir ve betik baştan durur:
//   STATUS_STEP_SECONDS=60 docker compose up -d --build --wait
//   node services/complaint-soap/scripts/evidence-complaint-flow.mjs > docs/evidence/soap/17-gateway-complaint-flow.txt   # bash
//
// Kanıt standart çıktıya yazılır. Gateway adresi sabittir: oturum belirteci yalnız bu makineye gönderilir.
// Her koşu yeni bir kullanıcı, bir mesaj ve bir ihbar açar; bunlar veritabanında kalır. Servisleri durdurmaz.
// Parola ve belirteç çıktıya yazılmaz. Ekran görüntüsü için aynı hesapla giriş yapılacaksa parola
// EVIDENCE_PASSWORD ile verilir; verilmezse rastgele üretilir. Beklenmeyen sonuçta çıkış kodu 1.
/* eslint-disable no-console -- komut satırı betiği, çıktısı kanıt dosyasıdır */
import { execFileSync, spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const base = 'http://127.0.0.1:8080';
// PATH'te aranmaz; yalnız bilinen kurulum yolları (Linux, Docker Desktop macOS ve Windows).
const docker = [
  '/usr/bin/docker',
  '/usr/local/bin/docker',
  String.raw`C:\Program Files\Docker\Docker\resources\bin\docker.exe`,
].find((path) => existsSync(path));
const container = (service) => `fraudshield-${service}-1`;
const password = process.env.EVIDENCE_PASSWORD ?? randomBytes(12).toString('hex');
const email = `k3-10-${randomBytes(4).toString('hex')}@example.test`;
const SYNC_WAIT_MS = 150_000; // eşitleme turu 60 sn'de bir

// Servislerden gelen metin çıktıya denetim karakteri (satır sonu ve sekme dışında) taşıyamaz.
const print = (text = '') => console.log(String(text).replace(/[^\P{Cc}\n\t]/gu, ''));
const json = (value) => JSON.stringify(value, null, 2);
function must(ok, text) {
  if (!ok) throw new Error(text);
}

async function call(method, path, { token, body } = {}) {
  const res = await fetch(`${base}${path}`, {
    method,
    headers: { ...(token && { Authorization: `Bearer ${token}` }), ...(body && { 'Content-Type': 'application/json' }) },
    ...(body && { body: JSON.stringify(body) }),
  });
  const text = await res.text();
  return { status: res.status, requestId: res.headers.get('x-request-id'), body: text ? JSON.parse(text) : null };
}

/** Konteynerin `since`ten beri yazdığı, verilen metni içeren log satırları. */
function logs(service, since, needle) {
  const { stdout, stderr } = spawnSync(docker, ['logs', '--since', since, container(service)], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  return `${stdout}${stderr}`.split('\n').map((line) => line.trim()).filter((line) => line.includes(needle));
}

function printLogs(services, since, requestId) {
  const found = {};
  for (const service of services) {
    found[service] = logs(service, since, requestId);
    print(`${service}:`);
    print(found[service].join('\n') || '(satır yok)');
    print();
  }
  return found;
}

async function main() {
  must(docker, 'docker bilinen kurulum yollarında bulunamadı (betiğin başındaki liste)');
  const since = new Date().toISOString();
  print(`# K3-10: gerçek ihbarın gateway ve complaint-soap'taki izi, ${since}`);
  print('# komut: node services/complaint-soap/scripts/evidence-complaint-flow.mjs');
  print();

  const health = await call('GET', '/health');
  print('## Yığın: GET /health');
  print(json(health.body));
  const step = execFileSync(docker, ['exec', container('complaint-soap'), 'printenv', 'STATUS_STEP_SECONDS'], { encoding: 'utf8' }).trim();
  print(`complaint-soap STATUS_STEP_SECONDS: ${step}`);
  must(Number(step) >= 60, `STATUS_STEP_SECONDS=${step}; 60 ya da üstü gerekir (betiğin başına bakın)`);
  must(health.body.services.complaintSoap === 'up', 'complaint-soap ayakta değil');

  // Hazırlık: kullanıcı ve ihbar edilecek mesaj
  const registered = await call('POST', '/api/v1/auth/register', { body: { email, password, fullName: 'K3-10 Deneme' } });
  must(registered.status === 201, `kayıt HTTP ${registered.status}`);
  const token = (await call('POST', '/api/v1/auth/login', { body: { email, password } })).body.accessToken;
  const message = await call('POST', '/api/v1/messages/analyze', {
    token,
    body: { text: 'Sayın müşterimiz, hesabınız askıya alınmıştır. Şifrenizi giriniz. Acil!', channel: 'sms', sender: '+905550000123' },
  });
  must(message.status === 200, `analiz HTTP ${message.status}`);
  print();
  print(`Hazırlık: ${email} kaydoldu, +905550000123 numarasından gelen mesaj analiz edildi (messageId ${message.body.id}).`);

  // 1) İhbar
  print();
  print('## 1. İhbar: POST /api/v1/complaints');
  const created = await call('POST', '/api/v1/complaints', { token, body: { messageId: message.body.id } });
  print(`HTTP ${created.status}  X-Request-Id: ${created.requestId}`);
  print(json(created.body));
  must(created.status === 201, `ihbar HTTP ${created.status}`);
  const { id, complaintNo } = created.body;
  must(/^[0-9a-f]{24}$/.test(id), `ihbar kimliği biçimi: ${id}`);
  must(/^CMP-\d{4}-[0-9A-Z]{8}$/.test(complaintNo), `complaintNo biçimi: ${complaintNo}`);
  await sleep(500);
  print();
  print('### Aynı requestId iki servisin logunda');
  print();
  const create = printLogs(['gateway', 'complaint-soap'], since, created.requestId);
  must(create.gateway.length > 0, 'gateway logunda requestId yok');
  must(create['complaint-soap'].some((line) => line.includes(complaintNo)), 'complaint-soap logunda requestId ve complaintNo birlikte yok');

  // 2) Ham zarf
  const detail = await call('GET', `/api/v1/complaints/${id}`, { token });
  print(`## 2. İhbar ayrıntısı: GET /api/v1/complaints/${id}`);
  print(`HTTP ${detail.status}  status: ${detail.body.status}`);
  print('statusHistory:');
  print(json(detail.body.statusHistory));
  print('rawSoapEnvelope.request:');
  print(detail.body.rawSoapEnvelope.request);
  print('rawSoapEnvelope.response:');
  print(detail.body.rawSoapEnvelope.response);
  must(detail.body.rawSoapEnvelope.response.includes(complaintNo), 'yanıt zarfında complaintNo yok');

  // 3) Elle ilerletme ve eşitleme
  print();
  print('## 3. Elle ilerletme (kurum tarafı)');
  print(`docker exec ${container('complaint-soap')} node scripts/advance-status.js ${complaintNo}`);
  const advancedAt = Date.now();
  print(execFileSync(docker, ['exec', container('complaint-soap'), 'node', 'scripts/advance-status.js', complaintNo], { encoding: 'utf8' }).trim());
  let synced;
  do {
    await sleep(2000);
    synced = (await call('GET', `/api/v1/complaints/${id}`, { token })).body;
  } while (synced.status === 'received' && Date.now() - advancedAt < SYNC_WAIT_MS);
  print();
  print(`## 4. Gateway eşitleme turundan sonra (${Math.round((Date.now() - advancedAt) / 1000)} sn): GET /api/v1/complaints/${id}`);
  print(`status: ${synced.status}`);
  print('statusHistory:');
  print(json(synced.statusHistory));
  must(synced.status === 'in_review', `beklenen in_review, gelen ${synced.status}`);

  // 5) Eşitleme turunun kendi requestId'si üç serviste
  await sleep(1500);
  const changed = logs('gateway', since, 'complaint status changed').find((line) => line.includes(complaintNo));
  must(changed, 'gateway logunda durum değişikliği satırı yok');
  const round = JSON.parse(changed).requestId;
  print();
  print(`### Eşitleme turunun requestId'si (${round}) üç serviste`);
  print('complaint-soap turda sorulan bütün ihbarları loglar; burada yalnız bu ihbarın satırı vardır.');
  print();
  print('gateway:');
  print(changed);
  print();
  const asked = logs('complaint-soap', since, round).filter((line) => line.includes(complaintNo));
  print('complaint-soap:');
  print(asked.join('\n') || '(satır yok)');
  print();
  const notified = logs('notification', since, round).filter((line) => line.includes(id) || line.includes('notificationId'));
  print('notification:');
  print(notified.join('\n') || '(satır yok)');
  must(asked.length > 0 && notified.length > 0, 'eşitleme turunun requestId\'si üç serviste birden yok');

  print();
  print('SONUÇ: ihbar ve eşitleme turu logları aynı requestId ile eşleşti, statusHistory received → in_review ilerledi');
}

try {
  await main();
} catch (err) {
  print();
  print(`SONUÇ: HATA: ${err.message}`);
  process.exitCode = 1;
}

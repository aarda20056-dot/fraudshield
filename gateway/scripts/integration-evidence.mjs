// K2-10 evidence: real Safe Browsing match, error mapping and request tracing,
// taken through the gateway's HTTP API against a running compose stack.
//
// From the repository root, with the stack healthy, seeded and started with
// SAFE_BROWSING_MODE=live and a real SAFE_BROWSING_API_KEY:
//   node gateway/scripts/integration-evidence.mjs <output-folder>
//
// It stops, pauses and restarts services, so use it on a disposable stack.
// COMPOSE_ARGS adds arguments to every `docker compose` call (project name,
// files); GATEWAY_URL changes the gateway address. Passwords and tokens are
// generated here and never written to the output; the last step checks that
// they are not in the service logs either.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';

const out = process.argv[2];
if (!out) throw new Error('usage: node gateway/scripts/integration-evidence.mjs <output-folder>');
const gateway = process.env.GATEWAY_URL ?? 'http://localhost:8080';
const composeArgs = (process.env.COMPOSE_ARGS ?? '').split(' ').filter(Boolean);
const TEST_URL = 'http://testsafebrowsing.appspot.com/s/phishing.html';
const LINK_TEXT = `Paketiniz teslim edilemedi, adresinizi dogrulayin: ${TEST_URL}`;
const PLAIN_TEXT = 'Merhaba, aksam yemege geliyor musun?';
const started = new Date();

const compose = (args, input) => execFileSync('docker', ['compose', ...composeArgs, ...args], { input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
const mongosh = (script) => compose(['exec', '-T', 'mongo', 'sh', '-c',
  'mongosh --quiet --username="$MONGO_INITDB_ROOT_USERNAME" --password="$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin fraudshield --file /dev/stdin'], script).trim();
const logs = (service) => compose(['logs', '--no-color', '--no-log-prefix', '--since', started.toISOString(), service]).split('\n').filter(Boolean);
const logsWith = (service, id) => logs(service).filter((line) => line.includes(id));
const pretty = (value) => JSON.stringify(value, null, 2);

let accessToken = null;
async function call(method, route, body) {
  const at = performance.now();
  const response = await fetch(`${gateway}${route}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(accessToken && { Authorization: `Bearer ${accessToken}` }) },
    body: body && JSON.stringify(body),
  });
  return {
    status: response.status, body: await response.json().catch(() => null),
    requestId: response.headers.get('x-request-id'), ms: Math.round(performance.now() - at),
  };
}
const analyze = (text, sender) => call('POST', '/api/v1/messages/analyze', { text, channel: 'sms', sender });
const complain = (messageId) => call('POST', '/api/v1/complaints', { messageId });
const save = (file, parts) => {
  const target = path.join(out, file);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, `${parts.join('\n')}\n`);
  process.stdout.write(`${target}\n`);
};

async function healthy(service) {
  compose(['up', '-d', '--no-deps', '--no-build', '--wait', '--wait-timeout', '60', service]);
  await sleep(1_000);
}
async function whileStopped(service, action) {
  compose(['stop', service]);
  try { return await action(); } finally { await healthy(service); }
}
async function whilePaused(service, action) {
  compose(['pause', service]);
  try { return await action(); } finally { compose(['unpause', service]); await healthy(service); }
}

async function safeBrowsing(health) {
  if (health.body.modes.safeBrowsingMode === 'mock') throw new Error('link-check runs in mock mode');
  mongosh(`db.blacklisted_domains.deleteMany({domain: 'testsafebrowsing.appspot.com'}); db.link_checks.deleteMany({domain: 'testsafebrowsing.appspot.com'});`);
  const first = await analyze(LINK_TEXT, '+905321112233');
  const record = mongosh(`print(EJSON.stringify(db.blacklisted_domains.findOne({domain: 'testsafebrowsing.appspot.com'}), null, 2))`);
  const second = await analyze(LINK_TEXT, '+905321112233');
  const section = (title, result) => [
    `## ${title}`, '', 'POST /api/v1/messages/analyze', pretty({ text: LINK_TEXT, channel: 'sms', sender: '+905321112233' }), '',
    `HTTP ${result.status}  X-Request-Id: ${result.requestId}  (${result.ms} ms)`, pretty(result.body), '',
    'link-check logu (aynı requestId):', ...logsWith('link-check', result.requestId), '',
  ];
  save('safe-browsing/01-live-match.txt', [
    `# Gerçek Safe Browsing eşleşmesi, ${started.toISOString()}`, '', 'GET /health', pretty(health.body), '',
    ...section('1. analiz: Google sorulur', first),
    'blacklisted_domains içindeki yeni kayıt (mongosh):', record, '',
    ...section('2. analiz, aynı mesaj: Google sorulmaz', second),
  ]);
  return first;
}

async function errorMapping() {
  const rows = [];
  const counts = () => mongosh(`print(db.messages.countDocuments({}) + '/' + db.analysis_results.countDocuments({}))`);
  const add = (scenario, result, record) => rows.push([scenario, `${result.status} ${result.body?.code ?? ''}`.trim(), `${result.ms} ms`, record]);
  const unwritten = async (scenario, run) => {
    const before = counts();
    const result = await run();
    add(scenario, result, counts() === before ? 'yazılmadı' : 'YAZILDI');
  };
  const complaintState = async (result) => (await call('GET', `/api/v1/complaints/${result.body.details.complaintId}`)).body.status;
  const ids = [];
  for (const sender of ['+905321112244', '+905321112255']) ids.push((await analyze(PLAIN_TEXT, sender)).body.id);

  await whileStopped('ml-service', () => unwritten('ml-service kapalı (stop)', () => analyze(PLAIN_TEXT)));
  await whilePaused('ml-service', () => unwritten('ml-service yanıt vermiyor (pause)', () => analyze(PLAIN_TEXT)));
  await whileStopped('link-check', async () => {
    const result = await analyze(LINK_TEXT);
    add('link-check kapalı (stop)', result, result.body.links?.map(({ verdict, source }) => `verdict ${verdict}, source ${source}`).join());
  });
  await whileStopped('notification', async () => {
    const result = await analyze(LINK_TEXT);
    add('notification kapalı (stop), yüksek risk', result, `riskLevel ${result.body.riskLevel}, familyNotified ${result.body.familyNotified}`);
  });
  await whileStopped('complaint-soap', async () => {
    const result = await complain(ids[0]);
    add('complaint-soap kapalı (stop)', result, `ihbar ${await complaintState(result)}`);
  });
  const retry = await complain(ids[0]);
  add('complaint-soap açıldı, aynı mesaj', retry, `ihbar ${retry.body.status}`);
  add('failed olmayan ihbarın tekrarı', await complain(ids[0]), 'değişmedi');
  await whilePaused('complaint-soap', async () => {
    const result = await complain(ids[1]);
    add('complaint-soap yanıt vermiyor (pause)', result, `ihbar ${await complaintState(result)}`);
  });
  save('gateway/10-error-mapping/error-mapping.md', [
    `# Hata eşleme denemesi, ${started.toISOString()}`, '',
    'Gateway\'in HTTP ucundan, çalışan compose yığınında. Beklenen değerler: `docs/api-conventions.md` §6.', '',
    '| Durum | Gateway yanıtı | Süre | Kayıt |', '|---|---|---|---|', ...rows.map((row) => `| ${row.join(' | ')} |`),
  ]);
}

async function tracing(analysis, secrets) {
  const complaint = await complain(analysis.body.id);
  const services = ['gateway', 'link-check', 'notification', 'ml-service', 'complaint-soap'];
  const all = Object.fromEntries(services.map((service) => [service, logs(service)]));
  const matching = (service, id) => [`${service}:`, ...all[service].filter((line) => line.includes(id)), ''];
  const leaks = Object.entries(secrets).map(([name, value]) => {
    const found = services.filter((service) => all[service].some((line) => line.includes(value)));
    return `${name}: ${found.length ? `BULUNDU (${found.join(', ')})` : 'yok'}`;
  });
  save('gateway/11-request-tracing/request-tracing.txt', [
    `# Tek isteğin servis loglarında izlenmesi, ${started.toISOString()}`, '',
    `## Analiz: requestId ${analysis.requestId}`, '',
    ...['gateway', 'link-check', 'notification'].flatMap((service) => matching(service, analysis.requestId)),
    `## Aynı analiz ml-service'te: message_id ${analysis.body.id}`, '', ...matching('ml-service', analysis.body.id),
    `## İhbar: HTTP ${complaint.status}, requestId ${complaint.requestId}`, '',
    ...['gateway', 'complaint-soap'].flatMap((service) => matching(service, complaint.requestId)),
    `## Gizli değer taraması (${services.map((service) => `${service} ${all[service].length}`).join(', ')} satır)`, '', ...leaks,
  ]);
}

const credentials = { email: `kanit.${Date.now()}@example.com`, password: `Kanit-${randomBytes(9).toString('hex')}` };
await call('POST', '/api/v1/auth/register', { ...credentials, fullName: 'Kanit Kullanicisi' });
const session = await call('POST', '/api/v1/auth/login', credentials);
accessToken = session.body.accessToken;
const health = await call('GET', '/health');
const analysis = await safeBrowsing(health);
await tracing(analysis, {
  parola: credentials.password, 'erişim belirteci': accessToken, 'yenileme belirteci': session.body.refreshToken,
  'mesaj metni': LINK_TEXT, 'mesajdaki tam adres': TEST_URL,
});
await errorMapping();

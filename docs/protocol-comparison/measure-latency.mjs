/* eslint-disable no-console */
// K3-11 / Ölçüm 2: 100 ardışık çağrının ortalama ve p95 süresi.
//
// Kullanım (depo kökünden, `npm ci` sonrası):
//   node docs/protocol-comparison/measure-latency.mjs <hedef> [--n 100] [--warmup 5]
//
// Hedefler:
//   soap-status    GetComplaintStatus (SOAP), gateway'in kendi istemcisiyle
//                  (gateway/src/clients/complaintSoapClient.js; WSDL'den üretilen `soap` istemcisi).
//                  Önce bir CreateComplaint ile complaintNo alınır.
//   soap-raw       Aynı çağrı, hazır zarfın fetch ile gönderilmesi (istemci kütüphanesi yükü yok).
//   rest-health    GET /health (gateway, kimlik doğrulamasız; alt servis yoklamalarını içerir).
//   rest-me        GET /api/v1/users/me (JWT doğrulama, izin denetimi, MongoDB okuma).
//   rest-analyze   POST /api/v1/messages/analyze. Gerçek orkestrasyon K2-08 (#110) ile gelir;
//                  o birleşmeden alınan sonuç sahte yanıtın süresidir, rapora girmez.
//   grpc-classify  ClassifyMessage (gRPC), contracts/proto/classifier.proto, 2 sn deadline.
//                  Rapordaki değer MODEL_BACKEND=real ile alınır; betik ml-service kipini
//                  GET /health üzerinden okuyup sonuca yazar.
//
// Ortam değişkenleri: GATEWAY_URL (http://localhost:8080), COMPLAINT_SOAP_URL
// (http://localhost:8001/complaint), ML_SERVICE_ADDRESS (localhost:50051).
// rest-me ve rest-analyze geçici bir kullanıcı açar (bkz. lib.mjs); e-posta ve parola dosyaya yazılmaz.
// Sonuç: results/latency-<hedef>.json; grpc-classify ve rest-analyze için latency-<hedef>-<modelBackend>.json
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import * as grpc from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';
import { createComplaintSoapClient } from '../../gateway/src/clients/complaintSoapClient.js';
import {
  GATEWAY_URL, HERE, ML_ADDRESS, REPO, SOAP_URL, loginTemporaryUser, machineInfo, summarize, writeOut,
} from './lib.mjs';

const TARGETS = ['soap-status', 'soap-raw', 'rest-health', 'rest-me', 'rest-analyze', 'grpc-classify'];
const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { n: { type: 'string', default: '100' }, warmup: { type: 'string', default: '5' } },
});
const target = positionals[0];
if (!TARGETS.includes(target)) {
  console.error(`hedef verin: ${TARGETS.join(' | ')}`);
  process.exit(2);
}
const N = Number(values.n);
const WARMUP = Number(values.warmup);
const sample = JSON.parse(readFileSync(join(HERE, 'sample-complaint.json'), 'utf8'));

async function health() {
  try {
    return await (await fetch(`${GATEWAY_URL}/health`)).json();
  } catch {
    return null;
  }
}

/** Her hedef: { setup() -> notlar, call() -> Promise, close() }. call() başarısızsa fırlatır. */
async function buildTarget(name) {
  switch (name) {
    case 'soap-status': {
      const client = createComplaintSoapClient({ endpoint: SOAP_URL });
      const created = await client.createComplaint(sample.request);
      const no = created.complaintNo;
      return {
        notes: { complaintNo: no, client: 'gateway/src/clients/complaintSoapClient.js (soap 1.14.2)' },
        call: () => client.getComplaintStatus(no),
      };
    }
    case 'soap-raw': {
      const client = createComplaintSoapClient({ endpoint: SOAP_URL });
      const { complaintNo } = await client.createComplaint(sample.request);
      const body =
        '<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://schemas.xmlsoap.org/soap/envelope/">' +
        `<soap:Body><GetComplaintStatus xmlns="urn:fraudshield:complaint:v1"><complaintNo>${complaintNo}</complaintNo>` +
        '</GetComplaintStatus></soap:Body></soap:Envelope>';
      const headers = {
        'Content-Type': 'text/xml; charset=utf-8',
        SOAPAction: '"urn:fraudshield:complaint:v1/GetComplaintStatus"',
      };
      return {
        notes: { complaintNo, client: 'fetch (Node yerleşik), hazır zarf' },
        call: async () => {
          const res = await fetch(SOAP_URL, { method: 'POST', headers, body });
          const text = await res.text();
          if (res.status !== 200 || !text.includes('GetComplaintStatusResponse')) throw new Error(`HTTP ${res.status}`);
        },
      };
    }
    case 'rest-health':
      return {
        notes: { endpoint: 'GET /health' },
        call: async () => {
          const res = await fetch(`${GATEWAY_URL}/health`);
          await res.arrayBuffer();
          if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
        },
      };
    case 'rest-me': {
      const token = await loginTemporaryUser();
      return {
        notes: { endpoint: 'GET /api/v1/users/me' },
        call: async () => {
          const res = await fetch(`${GATEWAY_URL}/api/v1/users/me`, { headers: { Authorization: `Bearer ${token}` } });
          await res.arrayBuffer();
          if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
        },
      };
    }
    case 'rest-analyze': {
      const token = await loginTemporaryUser();
      const body = JSON.stringify({ text: sample.request.messageText, sender: sample.request.reportedNumber, channel: 'sms' });
      return {
        notes: { endpoint: 'POST /api/v1/messages/analyze' },
        call: async () => {
          const res = await fetch(`${GATEWAY_URL}/api/v1/messages/analyze`, {
            method: 'POST',
            headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
            body,
          });
          await res.arrayBuffer();
          if (res.status !== 200) throw new Error(`HTTP ${res.status}`);
        },
      };
    }
    case 'grpc-classify': {
      const def = loadSync(join(REPO, 'contracts', 'proto', 'classifier.proto'), { keepCase: true, enums: String, defaults: true });
      const { ClassifierService } = grpc.loadPackageDefinition(def).fraudshield.v1;
      const client = new ClassifierService(ML_ADDRESS, grpc.credentials.createInsecure(), { 'grpc.enable_retries': 0 });
      let i = 0;
      const call = () =>
        new Promise((resolve, reject) => {
          i += 1;
          const req = { message_id: `k3-11-${String(i).padStart(4, '0')}`, text: sample.request.messageText, sender: sample.request.reportedNumber, channel: 'sms' };
          client.ClassifyMessage(req, { deadline: Date.now() + 2_000 }, (err, res) => (err ? reject(err) : resolve(res)));
        });
      return { notes: { address: ML_ADDRESS, proto: 'contracts/proto/classifier.proto' }, call, close: () => client.close() };
    }
    default:
      throw new Error(name);
  }
}

const before = await health();
const t = await buildTarget(target);
for (let i = 0; i < WARMUP; i += 1) await t.call();
const samples = [];
for (let i = 0; i < N; i += 1) {
  const start = performance.now();
  await t.call();
  samples.push(performance.now() - start);
}
t.close?.();

const result = {
  target,
  machine: machineInfo(),
  conditions: {
    sequential: true,
    warmupCalls: WARMUP,
    measuredCalls: N,
    gatewayHealthBefore: before ? { modes: before.modes, modelVersion: before.modelVersion, services: before.services } : null,
    ...t.notes,
  },
  stats: summarize(samples),
  samplesMs: samples.map((s) => Math.round(s * 100) / 100),
};
// Kipe bağlı hedeflerin sonucu kip adıyla ayrı dosyaya yazılır (ör. latency-grpc-classify-stub.json).
// Kip adı gateway yanıtından gelir; dosya adına yalnız bilinen değerler girer.
const backend = ['stub', 'real'].includes(before?.modes?.modelBackend) ? before.modes.modelBackend : 'unknown';
const modeSuffix = ['grpc-classify', 'rest-analyze'].includes(target) ? `-${backend}` : '';
writeOut(`results/latency-${target}${modeSuffix}.json`, `${JSON.stringify(result, null, 2)}\n`);
// Log satırına yalnız doğrulanmış hedef adı ve sayısal özet girer; gateway'den gelen kip adı süzülmüş değerdir.
console.log(`${TARGETS[TARGETS.indexOf(target)]} ${JSON.stringify(result.stats)} modelBackend=${backend}`);

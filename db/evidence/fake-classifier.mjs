// K4-09 / ORT-04 kanıtı için sahte sınıflandırıcı (gRPC, contracts/proto/classifier.proto).
// Gerçek ml-service yerine yalnız kanıt betiğinde kullanılır: amaç modelin doğruluğu değil, gateway'in
// tek bir analizden sonra veritabanına yazdıklarının izidir. Her istekte aynı yanıtı verir:
//   label FAKE_LABEL (fraud), risk_score FAKE_RISK_SCORE (55), tetikleyici URG-002 (seed'deki kalıp).
// Kullanım: node db/evidence/fake-classifier.mjs [port]   (varsayılan 50551; "listening <port>" yazar)
import * as grpc from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';
import { fileURLToPath } from 'node:url';

const proto = fileURLToPath(new URL('../../contracts/proto/classifier.proto', import.meta.url));
const { ClassifierService } = grpc.loadPackageDefinition(
  loadSync(proto, { keepCase: true, enums: String, defaults: true }),
).fraudshield.v1;

const label = `LABEL_${(process.env.FAKE_LABEL ?? 'fraud').toUpperCase()}`;
const riskScore = Number(process.env.FAKE_RISK_SCORE ?? 55);
const server = new grpc.Server();
server.addService(ClassifierService.service, {
  classifyMessage(call, callback) {
    callback(null, {
      label,
      risk_score: riskScore,
      probabilities: { normal: 0.2, advertisement: 0.1, fraud: 0.7 },
      triggers: [{ term: 'hemen', category: 'urgency', weight: 0.8, pattern_code: 'URG-002' }],
      model_version: 'k4-09-fake-classifier',
    });
  },
});
server.bindAsync(`127.0.0.1:${process.argv[2] ?? 50551}`, grpc.ServerCredentials.createInsecure(), (err, port) => {
  if (err) { process.stderr.write(`${err.message}\n`); process.exit(1); }
  process.stdout.write(`listening ${port}\n`);
});

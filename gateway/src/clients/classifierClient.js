import * as grpc from '@grpc/grpc-js';
import { loadSync } from '@grpc/proto-loader';
import health from 'grpc-health-check';
import { fileURLToPath } from 'node:url';
import { AppError, validationError } from '../lib/errors.js';

const proto = fileURLToPath(new URL('../../../contracts/proto/classifier.proto', import.meta.url));
export const { ClassifierService } = grpc.loadPackageDefinition(
  loadSync(proto, { keepCase: true, enums: String, defaults: true }),
).fraudshield.v1;
const Health = grpc.makeGenericClientConstructor(health.service, 'Health');
const labels = new Map([
  ['LABEL_NORMAL', 'normal'], ['LABEL_ADVERTISEMENT', 'advertisement'], ['LABEL_FRAUD', 'fraud'],
]);

function rpcError(code) {
  switch (code) {
    case grpc.status.UNAVAILABLE:
      return new AppError(503, 'ML_UNAVAILABLE', 'Sınıflandırma servisine ulaşılamıyor.');
    case grpc.status.DEADLINE_EXCEEDED:
      return new AppError(504, 'ML_TIMEOUT', 'Sınıflandırma servisi zamanında yanıt vermedi.');
    case grpc.status.INVALID_ARGUMENT:
      return validationError([], 'Mesaj sınıflandırma isteği geçersiz.');
    default:
      return new AppError(502, 'ML_BAD_RESPONSE', 'Sınıflandırma servisi geçersiz yanıt verdi.', { grpcStatus: code });
  }
}

/**
 * A stopped container has no DNS record or route, so grpc-js keeps trying to
 * connect and the call ends with DEADLINE_EXCEEDED. Without a connection the
 * service is down (503); only a connected service that stays silent is slow (504).
 */
function outcomeCode(client, code) {
  const connected = client.getChannel().getConnectivityState(false) === grpc.connectivityState.READY;
  return code === grpc.status.DEADLINE_EXCEEDED && !connected ? grpc.status.UNAVAILABLE : code;
}

function unary(client, method, payload) {
  return new Promise((resolve, reject) => {
    client[method](payload, { deadline: Date.now() + 2_000 }, (error, result) => {
      if (error) reject(rpcError(outcomeCode(client, error.code)));
      else resolve(result);
    });
  });
}

export function createClassifierClient({ address, catalog, logger }) {
  const credentials = grpc.credentials.createInsecure();
  const options = { 'grpc.enable_retries': 0 };
  const client = new ClassifierService(address, credentials, options);
  const probe = new Health(address, credentials, options);
  let lastVersion = null;
  return {
    async classifyMessage({ messageId, text, sender, channel, requestId }) {
      const start = performance.now();
      const reply = await unary(client, 'classifyMessage', { message_id: messageId, text, sender, channel });
      const label = labels.get(reply.label);
      if (!label || !reply.model_version || reply.risk_score < 0 || reply.risk_score > 100) {
        throw rpcError(grpc.status.OK);
      }
      lastVersion = reply.model_version;
      await catalog.ready;
      const matched = new Set();
      for (const { pattern_code: code } of reply.triggers) {
        const id = catalog.patternId(code);
        if (id) matched.add(id);
        else logger.warn({ code, requestId }, 'unknown classifier pattern');
      }
      logger.info({ message_id: messageId, requestId, modelVersion: lastVersion, durationMs: Math.round(performance.now() - start) }, 'message classified');
      return {
        label, riskScore: reply.risk_score, modelVersion: reply.model_version,
        probabilities: reply.probabilities,
        triggers: reply.triggers.map(({ term, category, weight }) => ({ term, category, weight })),
        matchedPatternIds: [...matched],
      };
    },
    async status() {
      const reply = await unary(probe, 'check', { service: 'fraudshield.v1.ClassifierService' });
      return reply.status === 'SERVING' ? 'up' : 'down';
    },
    async modelVersion() {
      return (await catalog.activeVersion()) ?? lastVersion;
    },
    close() { client.close(); probe.close(); },
  };
}

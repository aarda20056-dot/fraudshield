// Process entry point: wires the real dependencies and listens.
// Tests never import this file; they build the app with createApp().
import { MongoClient } from 'mongodb';
import dbModels from '@fraudshield/db-models';
import { createClassifierClient } from './clients/classifierClient.js';
import { createLinkCheckClient } from './clients/linkCheckClient.js';
import { createAnalyzer } from './modules/messages/analysis.js';
import { createHistory } from './modules/messages/history.js';
import { createComplaintReader } from './modules/complaints/reader.js';
import { createComplaintWriter } from './modules/complaints/writer.js';
import { serviceUnavailable } from './lib/errors.js';
import { createClassifierCatalog } from './lib/classifierCatalog.js';
import { createApp } from './app.js';
import { createAdminService } from './modules/admin/service.js';
import { createEducationService } from './modules/education/service.js';
import { createStatsService } from './modules/stats/service.js';
import { createComplaintSoapClient, endpointFor } from './clients/complaintSoapClient.js';
import { createNotificationClient } from './clients/notificationServiceClient.js';
import { createComplaintStatusSync } from './jobs/complaintStatusSync.js';
import { createMemoryStore } from './data/memoryStore.js';
import { createMongoStore } from './data/mongoStore.js';
import { keepConnecting } from './data/keepConnecting.js';
import { getConfig } from './config/index.js';
import { createLogger } from './lib/logger.js';
import { loadOpenapiDocument, permissionsByRoleFromContract } from './lib/openapi.js';
import { createMongoRolesRepository, createStaticRolesRepository } from './lib/rolesRepository.js';

function connectMongo(config) {
  // main() connects in the background (keepConnecting), so the gateway starts
  // (and /health answers) even while MongoDB is still coming up.
  //
  // Every wait on MongoDB is bounded here, because the driver's per-operation
  // `timeoutMS` is a no-op in this version: finding a server, opening a
  // connection, getting one from the pool, and waiting on a socket that went
  // silent (unlimited by default). The role lookup and the health check also
  // stop waiting on their own timers (requirePermission, routes/health.js).
  const client = new MongoClient(config.mongoUri, {
    appName: 'fraudshield-gateway',
    serverSelectionTimeoutMS: 2_000,
    connectTimeoutMS: 2_000,
    // The dashboard loads four stats endpoints alongside notifications and health.
    // Keep connections ready for that burst instead of opening them on its path.
    minPoolSize: 6,
    waitQueueTimeoutMS: 2_000,
    socketTimeoutMS: 10_000,
  });
  const db = client.db();
  const mongoStatus = async () => {
    try {
      await db.command({ ping: 1 });
      return 'up';
    } catch {
      return 'down';
    }
  };
  return { client, rolesRepository: createMongoRolesRepository(db), mongoStatus, store: createMongoStore(db) };
}

function main() {
  const config = getConfig();
  const logger = createLogger({ level: config.logLevel });

  let mongo = null;
  let closing = false;
  let rolesRepository;
  let mongoStatus = () => null;
  let store;
  if (config.mongoUri) {
    mongo = connectMongo(config);
    ({ rolesRepository, mongoStatus, store } = mongo);
    void keepConnecting(mongo.client, logger, { stopped: () => closing });
  } else {
    // Development only (config rejects a missing MONGO_URI in production).
    logger.warn(
      'MONGO_URI is not set: users and sessions live in memory and role permissions are derived from the OpenAPI contract',
    );
    store = createMemoryStore();
    rolesRepository = createStaticRolesRepository(
      permissionsByRoleFromContract(loadOpenapiDocument(config.openapiPath)),
    );
  }

  const catalog = createClassifierCatalog({ db: mongo?.client.db(), logger });
  const classifier = createClassifierClient({ address: config.mlServiceAddress, catalog, logger });
  const notificationClient = createNotificationClient({ baseUrl: config.notificationUrl });
  const complaintSoapClient = config.complaintSoapUrl
    ? createComplaintSoapClient({ endpoint: endpointFor(config.complaintSoapUrl) })
    : null;
  const analyze = createAnalyzer({
    classifier, catalog, db: mongo?.client.db(), store,
    recordAnalysisStats: mongo ? dbModels.createStatsRecorder(mongo.client.db()) : undefined,
    linkCheck: createLinkCheckClient({ baseUrl: config.linkCheckUrl, logger }),
    notify: async (userId, payload, req) => {
      try {
        const { recipientCount } = await notificationClient.send(
          { eventType: 'HIGH_RISK_DETECTED', userId, payload },
          { requestId: req.id },
        );
        req.log.info({ recipientCount, path: '/internal/notifications' }, 'risk notification completed');
        return recipientCount > 0;
      } catch {
        req.log.warn('risk notification unavailable');
        return false;
      }
    },
  });
  const history = createHistory(mongo?.client.db());
  const complaintReader = createComplaintReader(store);
  const complaintWriter = mongo && complaintSoapClient
    ? createComplaintWriter(mongo.client.db(), complaintSoapClient, store)
    : async () => { throw serviceUnavailable(); };
  // Without MONGO_URI the stats, education and admin endpoints answer 503, never a mock body.
  const stats = createStatsService(mongo?.client.db());
  const education = createEducationService(mongo?.client.db());
  const admin = createAdminService(mongo?.client.db());
  const app = createApp({
    config, rolesRepository, mongoStatus, store, logger, classifier, catalog, analyze, history,
    complaintReader, complaintWriter, stats, education, admin, notificationClient, complaintSoapClient,
  });
  const statusSync = complaintSoapClient && mongo
    ? createComplaintStatusSync({ store, complaintSoapClient, notificationClient, logger })
    : null;
  if (statusSync) statusSync.start();
  else logger.warn('complaint status sync is off: it needs COMPLAINT_SOAP_URL and MONGO_URI');

  // Express 5 calls the listen callback for a failed listen too, with the
  // error as its argument (port in use, no permission): only a call without
  // one means the port is open.
  const server = app.listen(config.port, (err) => {
    if (err) {
      logger.fatal({ err }, 'gateway could not start');
      process.exit(1);
      return;
    }
    logger.info(
      { port: config.port, modelBackend: config.modelBackend, nodeEnv: config.nodeEnv },
      'gateway listening',
    );
  });

  const shutdown = (signal) => {
    if (closing) return;
    closing = true;
    logger.info({ signal }, 'shutting down');
    statusSync?.stop();
    server.close(() => {
      classifier.close();
      catalog.close();
      Promise.resolve(mongo?.client.close())
        .catch(() => {})
        .finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
}

try {
  main();
} catch (err) {
  // Configuration errors name the variable, never its value.
  console.error(err.message);
  process.exit(1);
}

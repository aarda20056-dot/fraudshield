import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import swaggerUi from 'swagger-ui-express';
import { notFound } from './lib/errors.js';
import { createComplaintSoapClient, endpointFor } from './clients/complaintSoapClient.js';
import { createNotificationClient } from './clients/notificationServiceClient.js';
import { createMemoryStore } from './data/memoryStore.js';
import { createLogger } from './lib/logger.js';
import { loadOpenapiDocument } from './lib/openapi.js';
import { paginate, parsePagination } from './lib/pagination.js';
import { createAuthenticate } from './middleware/authenticate.js';
import { errorHandler, NOT_FOUND_MESSAGE, notFoundHandler } from './middleware/errorHandler.js';
import { httpLogger, requestId, REQUEST_ID_HEADER } from './middleware/requestId.js';
import { createRequirePermission } from './middleware/requirePermission.js';
import { validate } from './middleware/validate.js';
import { API_PREFIX, mountModules, registeredModules } from './modules/index.js';
import { createHealthHandler } from './routes/health.js';

const DOCS_PATH = `${API_PREFIX}/docs`;

// A JSON API renders nothing, so its responses may load nothing.
const apiHelmet = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: { defaultSrc: ["'none'"], frameAncestors: ["'none'"] },
  },
});

// Swagger UI ships its own scripts and styles from the same origin, uses
// inline styles and data: images, and calls the API from the browser.
const docsHelmet = helmet({
  contentSecurityPolicy: {
    useDefaults: false,
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:'],
      fontSrc: ["'self'", 'data:'],
      connectSrc: ["'self'"],
      objectSrc: ["'none'"],
      baseUri: ["'self'"],
      frameAncestors: ["'none'"],
    },
  },
});

const isDocsRequest = (req) => req.path === DOCS_PATH || req.path.startsWith(`${DOCS_PATH}/`);

// swagger-ui-express answers ".../package.json" itself with a plain-text 404.
// Such a request is handed to the error handler instead, so that every error
// response keeps the { code, message, details, requestId } body.
function docsAssetGuard(req, res, next) {
  if (req.path.endsWith('/package.json')) throw notFound(NOT_FOUND_MESSAGE);
  next();
}

/**
 * Builds the Express application without listening.
 *
 * @param {object} options
 * @param {object} options.config           frozen config from loadConfig()
 * @param {object} options.rolesRepository  { getPermissions(roleName) -> string[] | null }
 * @param {Function} [options.mongoStatus]  () => 'up' | 'down' | null (may be async)
 * @param {object} [options.store]          data store (src/data); in memory by default
 * @param {object} [options.stats]          stats service (modules/stats/service.js); mocks without it
 * @param {object} [options.logger]         pino logger
 * @param {object} [options.notificationClient] { send(event, {requestId}) }; HTTP to NOTIFICATION_URL by default
 * @param {object|null} [options.complaintSoapClient] SOAP client of complaint-soap; built from COMPLAINT_SOAP_URL by default, null without it
 * @param {object} [options.education]      education service (modules/education/service.js); mocks without it
 * @param {object} [options.admin]          admin service (modules/admin/service.js); mocks without it
 * @param {Array}  [options.modules]        module list; defaults to the registry
 */
export function createApp({
  config,
  rolesRepository,
  mongoStatus = () => null,
  classifier,
  catalog,
  stats,
  education,
  admin,
  analyze,
  history,
  complaintReader,
  complaintWriter,
  store = createMemoryStore(),
  logger = createLogger({ level: config.logLevel }),
  notificationClient = createNotificationClient({ baseUrl: config.notificationUrl }),
  complaintSoapClient = config.complaintSoapUrl
    ? createComplaintSoapClient({ endpoint: endpointFor(config.complaintSoapUrl) })
    : null,
  modules = registeredModules,
}) {
  const app = express();
  app.disable('x-powered-by');

  app.use(requestId());
  app.use(httpLogger(logger));
  app.use((req, res, next) => (isDocsRequest(req) ? docsHelmet : apiHelmet)(req, res, next));

  // Only the front end's origin may call the API or read /health from a browser.
  const corsMiddleware = cors({
    origin: config.corsOrigin,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: ['Authorization', 'Content-Type'],
    exposedHeaders: [REQUEST_ID_HEADER],
    maxAge: 600,
  });
  app.use([API_PREFIX, '/health'], corsMiddleware);

  app.get('/health', createHealthHandler({ config, mongoStatus, classifier }));

  // Swagger UI serves the contract file itself; nothing is copied into the gateway.
  // `serve` answers the UI's own assets and passes everything else on; the
  // page is mounted for GET /api/v1/docs/ only. Any other path or method
  // under /api/v1/docs therefore ends in the JSON 404 like the rest of the API.
  const openapiDocument = loadOpenapiDocument(config.openapiPath);
  app.use(DOCS_PATH, docsAssetGuard, swaggerUi.serve);
  app.get(DOCS_PATH, swaggerUi.setup(openapiDocument, { customSiteTitle: 'FraudShield Gateway API' }));

  // The JSON body is parsed here, before the module routes and so before
  // authenticate: public operations need it anyway. A body that is not valid
  // JSON is a 400 even on a protected route called without a token.
  app.use(API_PREFIX, express.json({ limit: '100kb' }));

  mountModules(
    app,
    {
      authenticate: createAuthenticate({ jwtSecret: config.jwtSecret }),
      requirePermission: createRequirePermission({ rolesRepository }),
      validate,
      paginate,
      parsePagination,
      analyze,
      history,
      complaintReader,
      complaintWriter,
      notificationClient,
      complaintSoapClient,
      classifier,
      catalog,
      stats,
      education,
      admin,
      config,
      store,
    },
    modules,
  );

  app.use(notFoundHandler());
  app.use(errorHandler({ logger }));
  return app;
}

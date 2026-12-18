// Single place where environment variables are read and validated.
// Everything else receives the frozen config object as a dependency.
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

const DEFAULT_OPENAPI_PATH = fileURLToPath(
  new URL('../../../contracts/openapi/gateway.yaml', import.meta.url),
);

// CORS_ORIGIN must be exactly what a browser sends in the Origin header:
// scheme, host and optional port, without a path or a trailing slash. The
// value is echoed in Access-Control-Allow-Origin and compared literally.
function isHttpOrigin(value) {
  let url;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === value;
}

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(8080),
    MODEL_BACKEND: z.enum(['real', 'stub']).default('stub'),
    ML_SERVICE_ADDRESS: z.string().min(1).default('ml-service:50051'),
    SAFE_BROWSING_MODE: z.enum(['live', 'mock']).default('mock'),
    // Internal link-check service, reached by service name inside the compose
    // network. Plain HTTP by design: the port is never published and the
    // services talk over the private network (docs/decisions.md §1).
    LINK_CHECK_URL: z.url({ protocol: /^https?$/ }).default('http://link-check:3001'), // NOSONAR
    NOTIFICATION_URL: z.url({ protocol: /^https?$/ }).default('http://notification:3002'), // NOSONAR
    COMPLAINT_SOAP_URL: z.url({ protocol: /^https?$/ }).optional(),
    MONGO_URI: z
      .string()
      .regex(/^mongodb(\+srv)?:\/\//, 'must start with mongodb:// or mongodb+srv://')
      .optional(),
    // Required in every NODE_ENV: no signing key lives in the source tree,
    // tests pass their own.
    JWT_SECRET: z
      .string({ error: 'is required' })
      .min(32, 'must be at least 32 characters'),
    // Lifetime of a refresh token (sessions.expiresAt); the access token is always 15 minutes.
    REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().min(1).max(90).default(7),
    // Optional rate limits (429 RATE_LIMITED); 0 turns a limit off.
    // Login attempts per client address and e-mail in 15 minutes.
    LOGIN_RATE_LIMIT: z.coerce.number().int().min(0).max(1000).default(10),
    // Analyses per user in one minute.
    ANALYZE_RATE_LIMIT: z.coerce.number().int().min(0).max(1000).default(30),
    CORS_ORIGIN: z
      .string()
      .refine(isHttpOrigin, 'must be an http(s) origin without a path or a trailing slash')
      .default('http://localhost:5173'),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
    OPENAPI_PATH: z.string().min(1).default(DEFAULT_OPENAPI_PATH),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && !env.MONGO_URI) {
      ctx.addIssue({ code: 'custom', path: ['MONGO_URI'], message: 'is required in production' });
    }
  });

const KEYS = Object.keys(envSchema.shape);

/**
 * Builds a frozen config object from an environment map.
 * Empty strings count as "not set" so that `VAR=` lines in .env fall back to defaults.
 * Throws an Error that names the offending variables but never their values.
 */
export function loadConfig(env = process.env) {
  const input = {};
  for (const key of KEYS) {
    if (env[key] !== undefined && env[key] !== '') input[key] = env[key];
  }
  const parsed = envSchema.safeParse(input);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || '(env)'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid gateway configuration: ${problems}`);
  }
  const data = parsed.data;
  return Object.freeze({
    nodeEnv: data.NODE_ENV,
    port: data.PORT,
    modelBackend: data.MODEL_BACKEND,
    mlServiceAddress: data.ML_SERVICE_ADDRESS,
    safeBrowsingMode: data.SAFE_BROWSING_MODE,
    linkCheckUrl: data.LINK_CHECK_URL,
    notificationUrl: data.NOTIFICATION_URL,
    complaintSoapUrl: data.COMPLAINT_SOAP_URL,
    mongoUri: data.MONGO_URI ?? null,
    jwtSecret: data.JWT_SECRET,
    refreshTokenTtlDays: data.REFRESH_TOKEN_TTL_DAYS,
    loginRateLimit: data.LOGIN_RATE_LIMIT,
    analyzeRateLimit: data.ANALYZE_RATE_LIMIT,
    corsOrigin: data.CORS_ORIGIN,
    logLevel: data.LOG_LEVEL ?? (data.NODE_ENV === 'test' ? 'silent' : 'info'),
    openapiPath: data.OPENAPI_PATH,
  });
}

let cached;

/** The process-wide config: process.env is read once, on first use. */
export function getConfig() {
  cached ??= loadConfig(process.env);
  return cached;
}

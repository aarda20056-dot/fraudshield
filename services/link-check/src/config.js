// Single place where environment variables are read and validated.
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  // live: Google Safe Browsing (K2-07). mock: a fixed local list, no call to Google.
  SAFE_BROWSING_MODE: z.enum(['live', 'mock']).default('mock'),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
});

const KEYS = Object.keys(envSchema.shape);

/**
 * Builds a frozen config object from an environment map. Empty strings count
 * as "not set". Throws an Error that names the offending variables but never
 * their values.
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
    throw new Error(`Invalid link-check configuration: ${problems}`);
  }
  const data = parsed.data;
  return Object.freeze({
    nodeEnv: data.NODE_ENV,
    port: data.PORT,
    safeBrowsingMode: data.SAFE_BROWSING_MODE,
    logLevel: data.LOG_LEVEL ?? (data.NODE_ENV === 'test' ? 'silent' : 'info'),
  });
}

// Single place where environment variables are read and validated.
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  // live: Google Safe Browsing (K2-07). mock: a fixed local list, no call to Google.
  SAFE_BROWSING_MODE: z.enum(['live', 'mock']).default('mock'),
  SAFE_BROWSING_API_KEY: z.string().optional(),
  MONGO_URI: z.string().optional(),
  LINK_CACHE_TTL_MINUTES: z.coerce.number().int().positive().default(30),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).optional(),
});

/**
 * Frozen config built from an environment map. A variable set to an empty
 * string falls back to its default. The error names the variables at fault,
 * never their values.
 */
export function loadConfig(env = process.env) {
  const known = Object.entries(env).filter(([key, value]) => key in envSchema.shape && value !== '');
  const result = envSchema.safeParse(Object.fromEntries(known));
  if (!result.success) {
    throw new Error(`Invalid link-check configuration:\n${z.prettifyError(result.error)}`);
  }
  const { NODE_ENV, PORT, SAFE_BROWSING_MODE, LOG_LEVEL } = result.data;
  return Object.freeze({
    nodeEnv: NODE_ENV,
    port: PORT,
    safeBrowsingMode: SAFE_BROWSING_MODE,
    apiKey: result.data.SAFE_BROWSING_API_KEY,
    mongoUri: result.data.MONGO_URI,
    cacheMinutes: result.data.LINK_CACHE_TTL_MINUTES,
    logLevel: LOG_LEVEL ?? (NODE_ENV === 'test' ? 'silent' : 'info'),
  });
}

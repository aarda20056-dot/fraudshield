#!/usr/bin/env node
// Prints a signed development access token (HS256) to stdout.
//
//   JWT_SECRET=... node scripts/dev-token.js --role admin
//   npm run token:dev -w gateway -- --role user --expires-in 3600
//
// Options: --role user|admin (default user), --sub <user id>,
//          --expires-in <seconds> (default 900 = 15 minutes).
// Real login arrives in phase 2; until then this is how a token is obtained
// for curl and Swagger UI. It refuses to run with NODE_ENV=production.
import { parseArgs } from 'node:util';
import { ACCESS_TOKEN_TTL_SECONDS, signAccessToken } from '../src/lib/tokens.js';

// Ids of the demo users in the contract examples and seed data.
const DEFAULT_SUBJECTS = {
  user: '6650a0000000000000000001',
  admin: '6650a0000000000000000002',
};

function fail(message) {
  console.error(`dev-token: ${message}`);
  process.exit(1);
}

if (process.env.NODE_ENV === 'production') {
  fail('refusing to issue development tokens when NODE_ENV=production');
}

let values;
try {
  ({ values } = parseArgs({
    options: {
      role: { type: 'string', default: 'user' },
      sub: { type: 'string' },
      'expires-in': { type: 'string', default: String(ACCESS_TOKEN_TTL_SECONDS) },
    },
  }));
} catch (err) {
  fail(err.message);
}

const { role } = values;
if (!Object.hasOwn(DEFAULT_SUBJECTS, role)) fail('--role must be "user" or "admin"');

const sub = values.sub ?? DEFAULT_SUBJECTS[role];
if (!/^[0-9a-f]{24}$/.test(sub)) fail('--sub must be a 24-character lowercase hex id');

const expiresIn = Number(values['expires-in']);
if (!Number.isInteger(expiresIn) || expiresIn < 1 || expiresIn > 86_400) {
  fail('--expires-in must be a number of seconds between 1 and 86400');
}

const secret = process.env.JWT_SECRET;
if (!secret || secret.length < 32) fail('JWT_SECRET must be set (at least 32 characters)');

console.log(signAccessToken({ sub, role }, secret, { expiresIn }));

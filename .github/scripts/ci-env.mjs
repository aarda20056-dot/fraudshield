// Writes a throwaway .env for CI from .env.example: every empty MONGO_*_PASSWORD
// and JWT_SECRET gets a random value. Never used outside CI.
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';

const secret = () => randomBytes(24).toString('base64url');
const lines = readFileSync('.env.example', 'utf8')
  .split(/\r?\n/)
  .map((line) => (/^(MONGO_[A-Z_]+_PASSWORD|JWT_SECRET)=$/.test(line) ? `${line}${secret()}` : line));
writeFileSync('.env', lines.join('\n'));
const filled = lines.filter((line) => /^(MONGO_[A-Z_]+_PASSWORD|JWT_SECRET)=./.test(line)).length;
console.log(`.env written, ${filled} secrets generated`);

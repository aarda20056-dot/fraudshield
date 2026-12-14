// K3-11 ölçüm betiklerinin ortak yardımcıları: istatistik, makine bilgisi, dosya yazımı,
// geçici test kullanıcısıyla REST girişi.
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = dirname(fileURLToPath(import.meta.url));
export const REPO = join(HERE, '..', '..');

export const GATEWAY_URL = process.env.GATEWAY_URL ?? 'http://localhost:8080';
export const SOAP_URL = process.env.COMPLAINT_SOAP_URL ?? 'http://localhost:8001/complaint';
export const ML_ADDRESS = process.env.ML_SERVICE_ADDRESS ?? 'localhost:50051';

/** Ondalığı sabit sayıya yuvarlar. */
export const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

/** Ortalama, p50, p95 (en yakın sıra yöntemi), en küçük, en büyük; milisaniye. */
export function summarize(samples) {
  const s = [...samples].sort((a, b) => a - b);
  const rank = (p) => s[Math.max(0, Math.ceil((p / 100) * s.length) - 1)];
  const mean = s.reduce((a, b) => a + b, 0) / s.length;
  return {
    n: s.length,
    meanMs: round(mean),
    p50Ms: round(rank(50)),
    p95Ms: round(rank(95)),
    minMs: round(s[0]),
    maxMs: round(s[s.length - 1]),
  };
}

// Kabuk kullanılmaz: komut ve argümanlar ayrı verilir.
function tryExec(file, args) {
  try {
    return execFileSync(file, args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return null;
  }
}

/** Ölçümün alındığı makine ve araç sürümleri (gizli değer içermez). */
export function machineInfo() {
  const cpus = os.cpus();
  return {
    takenAt: new Date().toISOString(),
    os: `${os.type()} ${os.release()} (${os.arch()})`,
    cpu: cpus[0]?.model?.trim() ?? null,
    logicalCores: cpus.length,
    totalMemGiB: round(os.totalmem() / 1024 ** 3, 1),
    node: process.version,
    docker: tryExec('docker', ['version', '--format', '{{.Server.Version}}']),
  };
}

// Çıktı yalnız bu klasörün altına yazılır; dışarı çıkan yol reddedilir.
export function writeOut(relPath, content) {
  const full = resolve(HERE, relPath);
  if (!full.startsWith(HERE + sep)) throw new Error(`çıktı yolu ${HERE} dışında: ${relPath}`);
  mkdirSync(dirname(full), { recursive: true });
  writeFileSync(full, content);
  return full;
}

/**
 * Ölçüm için geçici bir kullanıcı açar ve giriş yapar. E-posta ve parola her koşuda
 * rastgele üretilir, yalnızca bellekte tutulur; hiçbir dosyaya ya da çıktıya yazılmaz.
 */
export async function loginTemporaryUser() {
  const email = `k3-11-measure-${randomBytes(4).toString('hex')}@example.test`;
  const password = randomBytes(16).toString('hex');
  const post = (path, body) =>
    fetch(`${GATEWAY_URL}/api/v1${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
  const reg = await post('/auth/register', { email, password, fullName: 'K3-11 Olcum' });
  if (reg.status !== 201) throw new Error(`kayıt başarısız: HTTP ${reg.status}`);
  const login = await post('/auth/login', { email, password });
  if (login.status !== 200) throw new Error(`giriş başarısız: HTTP ${login.status}`);
  const { accessToken } = await login.json();
  return accessToken;
}

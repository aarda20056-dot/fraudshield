// Paylaşılan compose yığınının konteynerleri üzerinde işlemler. Konteyner
// compose etiketleriyle bulunur (proje adı E2E_COMPOSE_PROJECT, varsayılan
// fraudshield), böylece .env dosyası ve çalışma klasörü gerekmez.
// stopService/startService yalnızca E2E_DESTRUCTIVE=1 senaryolarında çağrılır.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { COMPOSE_PROJECT } from './config.mjs';

const run = promisify(execFile);

async function docker(...args) {
  const { stdout } = await run('docker', args, { timeout: 120_000 });
  return stdout.trim();
}

/** Servisin (çalışan ya da durmuş) konteyner kimliği; yoksa null. */
export async function containerId(service) {
  const ids = await docker(
    'ps', '-aq',
    '--filter', `label=com.docker.compose.project=${COMPOSE_PROJECT}`,
    '--filter', `label=com.docker.compose.service=${service}`,
  );
  return ids.split(/\s+/).find(Boolean) ?? null;
}

async function requireContainer(service) {
  const id = await containerId(service);
  if (!id) throw new Error(`${COMPOSE_PROJECT} projesinde ${service} konteyneri yok`);
  return id;
}

export async function execInService(service, ...command) {
  return docker('exec', await requireContainer(service), ...command);
}

export async function stopService(service) {
  await docker('stop', await requireContainer(service));
}

export async function startService(service) {
  await docker('start', await requireContainer(service));
}

/** Kurum tarafında ihbar durumunu bir adım ilerletir (services/complaint-soap/scripts/advance-status.js). */
export async function advanceComplaintStatus(complaintNo) {
  return execInService('complaint-soap', 'node', 'scripts/advance-status.js', complaintNo);
}

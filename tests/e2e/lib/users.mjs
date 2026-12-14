// Her koşuda benzersiz e-postalı test kullanıcıları (gerçek auth modülü:
// POST /auth/register ve POST /auth/login). Parola rastgele üretilir, dosyaya yazılmaz.
import { randomUUID } from 'node:crypto';
import { api, expectStatus } from './http.mjs';

export async function createUser(label) {
  const email = `e2e-${label}-${randomUUID()}@example.com`;
  const password = randomUUID();
  const fullName = `E2E ${label}`;
  expectStatus(await api('POST', '/auth/register', { body: { email, password, fullName } }), 201, `${label} kaydı`);
  const login = expectStatus(await api('POST', '/auth/login', { body: { email, password } }), 200, `${label} girişi`);
  return { email, fullName, id: login.user.id, token: login.accessToken };
}

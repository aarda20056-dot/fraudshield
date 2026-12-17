// Gateway REST istemcisi: yalnızca /api/v1 uçları ve kökteki /health.
import assert from 'node:assert/strict';
import { GATEWAY_URL, REQUEST_TIMEOUT_MS } from './config.mjs';

async function send(url, { method = 'GET', token, body } = {}) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const response = await fetch(url, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const text = await response.text();
  let json = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = text;
    }
  }
  return { status: response.status, body: json, headers: response.headers };
}

/** `api('POST', '/family-groups', { token, body })` → `{status, body, headers}`. */
export function api(method, path, options = {}) {
  return send(new URL(`/api/v1${path}`, GATEWAY_URL), { ...options, method });
}

/** Kökteki GET /health (/api/v1 dışında, kimlik doğrulama istemez). */
export async function health() {
  return send(new URL('/health', GATEWAY_URL));
}

/** Durum kodunu doğrular, gövdeyi döndürür; uymazsa iletide gövde de görünür. */
export function expectStatus(response, status, label) {
  assert.equal(
    response.status,
    status,
    `${label}: beklenen HTTP ${status}, gelen ${response.status} ${JSON.stringify(response.body)}`,
  );
  return response.body;
}

/** Hata gövdesini {code, message, details, requestId} biçimiyle doğrular. */
export function expectError(response, status, code, label) {
  const body = expectStatus(response, status, label);
  assert.equal(body?.code, code, `${label}: beklenen hata kodu ${code}, gelen ${JSON.stringify(body)}`);
  assert.equal(typeof body.requestId, 'string', `${label}: hata gövdesinde requestId yok`);
  return body;
}

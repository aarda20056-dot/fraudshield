// Helpers around contracts/openapi/gateway.yaml. The contract is read from
// the repository (never copied), so Swagger UI and the tests always see the
// file that was reviewed.
import { readFileSync } from 'node:fs';
import { load } from 'js-yaml';

export const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'];

export function loadOpenapiDocument(path) {
  let text;
  try {
    text = readFileSync(path, 'utf8');
  } catch (cause) {
    throw new Error(`Cannot read the OpenAPI contract at ${path} (set OPENAPI_PATH)`, { cause });
  }
  const document = load(text);
  if (!document || typeof document !== 'object' || !document.paths) {
    throw new Error(`The file at ${path} is not an OpenAPI document`);
  }
  return document;
}

/** Follows local `$ref` pointers (`#/components/...`) until a concrete node is reached. */
export function resolveRef(document, node) {
  let current = node;
  const seen = new Set();
  while (current && typeof current === 'object' && typeof current.$ref === 'string') {
    if (seen.has(current.$ref)) throw new Error(`Circular $ref: ${current.$ref}`);
    seen.add(current.$ref);
    if (!current.$ref.startsWith('#/')) throw new Error(`Only local $ref is supported: ${current.$ref}`);
    current = current.$ref
      .slice(2)
      .split('/')
      .map((part) => part.replaceAll('~1', '/').replaceAll('~0', '~'))
      .reduce((target, key) => target?.[key], document);
    if (current === undefined) throw new Error(`Unresolved $ref: ${[...seen].at(-1)}`);
  }
  return current;
}

/**
 * Flat list of the contract's operations:
 * { method, path, operationId, tag, role, permission, operation }.
 * `path` is the contract path (`/messages/{id}`), relative to /api/v1.
 */
export function listOperations(document) {
  const operations = [];
  for (const [path, pathItem] of Object.entries(document.paths ?? {})) {
    for (const method of HTTP_METHODS) {
      const operation = pathItem[method];
      if (!operation) continue;
      operations.push({
        method,
        path,
        operationId: operation.operationId,
        tag: operation.tags?.[0],
        role: operation['x-role'],
        permission: operation['x-permission'] ?? null,
        operation: {
          ...operation,
          parameters: [...(pathItem.parameters ?? []), ...(operation.parameters ?? [])],
        },
      });
    }
  }
  return operations;
}

/**
 * Role -> permissions map implied by the contract: an operation marked
 * `x-role: user` grants its permission to both roles, `x-role: admin` only
 * to admin. Used for local runs without MongoDB; the seeded `roles`
 * collection is the source of truth everywhere else.
 */
export function permissionsByRoleFromContract(document) {
  const roles = { user: new Set(), admin: new Set() };
  for (const { role, permission } of listOperations(document)) {
    if (!permission) continue;
    roles.admin.add(permission);
    if (role === 'user') roles.user.add(permission);
  }
  return { user: [...roles.user], admin: [...roles.admin] };
}

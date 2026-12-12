// Contract conformance: every operation in contracts/openapi/gateway.yaml is
// exercised against the gateway as the registry builds it.
//
//   (a) the route exists and answers with the contract's success status
//   (b) the success body validates against the contract's response schema
//       (express-openapi-validator, response validation)
//   (c) list operations return the { items, page, limit, total } envelope and
//       reflect page/limit
//   (d) without a token every non-public operation answers 401
//   (e) with a user token every x-role: admin operation answers 403
//   (f) the route checks exactly the operation's x-permission
//   (g) for a module that still serves mocks: the body served for the default
//       request (the request example, no query) and the mock file both equal
//       the contract's success example, when the contract has one. A module
//       on real data (auth since K2-05) is checked by (a)-(f) against seeded
//       records (test/fixtures.js) instead.
//   (h) a path parameter that breaks its contract schema is a 400
//
// What (b) covers is reported by the "response validation coverage" test:
// operations with a response schema are validated, 204 answers have no body,
// and draft operations whose success body is not in the contract yet are
// accepted as their owner's mock returns them.
//
// The operations are read from the contract, never listed by hand: an
// operation added to the contract fails here until its module serves it.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { describe, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import express, { Router } from 'express';
import * as OpenApiValidator from 'express-openapi-validator';
import request from 'supertest';
import { listOperations, resolveRef } from '../src/lib/openapi.js';
import { createMemoryStore } from '../src/data/memoryStore.js';
import { API_PREFIX, MODULE_NAMES, registeredModules } from '../src/modules/index.js';
import { seedStore } from './fixtures.js';
import { bearer, buildApp, CONTRACT_PATH, loadContract, readPermissionTable, UUID_PATTERN } from './helpers.js';

const contract = loadContract();
const operations = listOperations(contract);
const permissionTable = readPermissionTable();

// Puts a gateway app behind a response validator. Schema violations are
// collected instead of thrown so that a failing test can show them.
function withResponseValidation(gateway) {
  const errors = [];
  const app = express();
  app.use(
    OpenApiValidator.middleware({
      apiSpec: CONTRACT_PATH,
      validateRequests: false,
      validateSecurity: false,
      ignoreUndocumented: true,
      validateResponses: {
        onError: (err, body, req) => {
          errors.push(`${req.method} ${req.originalUrl}: ${err.message}`);
        },
      },
    }),
  );
  app.use(gateway);
  return { app, errors };
}

// One store behind both apps; every request starts from freshly seeded records.
const store = createMemoryStore();
const MOCK_MODULES = new Set(registeredModules.filter((m) => m.servesMocks).map((m) => m.name));

const { app: validatedApp, errors: responseErrors } = withResponseValidation(buildApp({ store }));

// The same gateway with a role that holds no permission at all (for f).
const NO_PERMISSION_ROLE = 'nopermission';
const restrictedApp = buildApp({ roles: { ...permissionTable, [NO_PERMISSION_ROLE]: [] }, store });

const title = ({ method, path, operationId }) => `${method.toUpperCase()} ${path} (${operationId})`;

const jsonContent = (node) => resolveRef(contract, node)?.content?.['application/json'];

const exampleOf = (content) =>
  content?.example ?? Object.values(content?.examples ?? {}).map((e) => resolveRef(contract, e).value)[0];

// The success response a mock answers with. A POST that documents 201 next
// to 200 (new record vs. an existing one retried or updated) is mocked as
// the creation: the other case needs stored state.
function successOf({ method, operation }) {
  const documented = Object.keys(operation.responses).filter((code) => /^2\d\d$/.test(code));
  const status = method === 'post' && documented.includes('201') ? '201' : documented[0];
  assert.ok(status, 'the operation documents a 2xx response');
  const content = jsonContent(operation.responses[status]);
  return { status: Number(status), schema: content?.schema, example: exampleOf(content) };
}

// How the success response of an operation is checked:
//   'schema'  the body is validated against the contract's response schema
//   'no-body' the contract documents 204: the answer must be empty
//   'draft'   x-status: draft and the success body is not in the contract yet
//             ("şema K3-02'de"). The owner's mock body is accepted as it is;
//             once the schema is added it is validated like the others.
// A finished operation without a response schema is none of these and fails.
function validationKind(op) {
  const { status, schema } = successOf(op);
  if (schema) return 'schema';
  if (status === 204) return 'no-body';
  if (op.operation['x-status'] === 'draft') return 'draft';
  return 'unspecified';
}

const NO_BODY_EXPECTED = /should NOT have a body/;
function schemaViolations(op) {
  const isUnspecifiedDraft = validationKind(op) === 'draft';
  return responseErrors.filter((error) => !(isUnspecifiedDraft && NO_BODY_EXPECTED.test(error)));
}

const SUCCESS_TEST_TITLES = {
  schema: 'answers with the success status and a body that matches the response schema',
  'no-body': 'answers with the success status and no body',
  draft: 'answers with the success status (draft: no response schema in the contract yet, body not validated)',
};

function sampleValue(parameter) {
  const schema = resolveRef(contract, parameter.schema) ?? {};
  const example = parameter.example ?? schema.example;
  if (example !== undefined) return String(example);
  const length = Math.min(Math.max(schema.minLength ?? 0, 8), schema.maxLength ?? 64);
  return 'a'.repeat(length);
}

const pathParametersOf = ({ operation }) =>
  operation.parameters.map((parameter) => resolveRef(contract, parameter)).filter((p) => p.in === 'path');

// `pathValues` replaces the sample value of the named path parameters.
function urlOf(op, query = '', pathValues = {}) {
  const parameters = pathParametersOf(op);
  const filled = op.path.replace(/\{(\w+)\}/g, (placeholder, name) => {
    const parameter = parameters.find((p) => p.name === name);
    assert.ok(parameter, `path parameter {${name}} is declared`);
    return encodeURIComponent(pathValues[name] ?? sampleValue(parameter));
  });
  return `${API_PREFIX}${filled}${query}`;
}

// A value that breaks the schema of a path parameter, or undefined when the
// schema accepts any non-empty string (a slug).
function invalidValue(parameter) {
  const schema = resolveRef(contract, parameter.schema) ?? {};
  if (schema.pattern && !new RegExp(schema.pattern).test('not-valid')) return 'not-valid';
  if (schema.minLength > 1) return 'x';
  return undefined;
}

// [{ name, value }] for the path parameters of an operation that can be invalid.
const constrainedPathParametersOf = (op) =>
  pathParametersOf(op)
    .map((parameter) => ({ name: parameter.name, value: invalidValue(parameter) }))
    .filter(({ value }) => value !== undefined);

const isListOperation = ({ operation }) =>
  operation.parameters.some((parameter) => parameter.$ref === '#/components/parameters/Page');

// Registering the example e-mail needs a store without that user; every other
// operation finds the contract user, its devices and its refresh token. The
// family operations also find the contract user's group (test/fixtures.js),
// except creating one, which needs a user without a group.
async function send(app, op, { headers = {}, query = '', withBody = true, pathValues } = {}) {
  await seedStore(store, {
    withUser: op.operationId !== 'registerUser',
    withFamily: op.tag === 'family' && op.operationId !== 'createFamilyGroup',
  });
  let req = request(app)[op.method](urlOf(op, query, pathValues)).set(headers);
  const body = exampleOf(jsonContent(op.operation.requestBody));
  if (withBody && body !== undefined) req = req.send(body);
  return req;
}

function assertErrorBody(res, status, code) {
  assert.equal(res.status, status);
  assert.deepEqual(Object.keys(res.body).sort(), ['code', 'details', 'message', 'requestId']);
  assert.equal(res.body.code, code);
  assert.equal(typeof res.body.message, 'string');
  assert.match(res.body.requestId, UUID_PATTERN);
  assert.equal(res.headers['x-request-id'], res.body.requestId);
}

test('the contract is readable and every operation maps to a known module', () => {
  assert.ok(operations.length > 0);
  for (const op of operations) {
    assert.ok(op.operationId, `${op.method} ${op.path} has an operationId`);
    assert.ok(MODULE_NAMES.includes(op.tag), `${title(op)}: tag "${op.tag}" is a module name`);
    assert.ok(['public', 'user', 'admin'].includes(op.role), `${title(op)}: x-role`);
    assert.equal(op.permission === null, op.role === 'public', `${title(op)}: x-permission`);
  }
});

test('every module serves at least one operation of the contract', () => {
  const tags = new Set(operations.map((op) => op.tag));
  assert.deepEqual([...MODULE_NAMES].sort(), [...tags].sort());
});

test('the response validator reports a body that breaks the contract', async () => {
  const broken = {
    name: 'auth',
    createRouter: () => Router().get('/users/me', (req, res) => res.json({ id: 'not-an-object-id' })),
  };
  const { app, errors } = withResponseValidation(buildApp({ modules: [broken] }));
  const res = await request(app).get(`${API_PREFIX}/users/me`);
  assert.equal(res.status, 200);
  assert.equal(errors.length, 1);
  assert.match(errors[0], /^GET \/api\/v1\/users\/me: /);
});

test('response validation coverage: every operation is validated, empty, or a draft without a schema', (t) => {
  const byKind = Object.groupBy(operations, validationKind);
  const ids = (kind) => (byKind[kind] ?? []).map((op) => op.operationId);
  assert.deepEqual(ids('unspecified'), [], 'a finished operation documents its success body');
  for (const op of byKind.draft ?? []) {
    assert.equal(successOf(op).example, undefined, `${title(op)}: an example needs a schema`);
  }
  t.diagnostic(`validated against the response schema: ${ids('schema').length} of ${operations.length}`);
  t.diagnostic(`204 without a body: ${ids('no-body').length} (${ids('no-body').join(', ')})`);
  t.diagnostic(
    `draft, success body not in the contract yet (not validated): ${ids('draft').length} (${ids('draft').join(', ')})`,
  );
});

for (const op of operations) {
  const role = op.role === 'admin' ? 'admin' : 'user';
  const headers = op.role === 'public' ? {} : bearer(role);

  describe(title(op), () => {
    test(SUCCESS_TEST_TITLES[validationKind(op)] ?? 'documents its success response', async () => {
      const success = successOf(op);
      responseErrors.length = 0;
      const res = await send(validatedApp, op, { headers });

      assert.equal(res.status, success.status, JSON.stringify(res.body));
      assert.deepEqual(schemaViolations(op), [], 'response schema violations');
      assert.match(res.headers['x-request-id'], UUID_PATTERN);
      if (success.status === 204) {
        assert.equal(res.text, '');
      } else if (success.schema) {
        assert.match(res.headers['content-type'], /^application\/json/);
      }
    });

    // 204 answers and draft operations have no success example to compare with.
    const { example } = successOf(op);
    if (example !== undefined && MOCK_MODULES.has(op.tag)) {
      test('serves the success example of the contract for the default request', async () => {
        const res = await send(validatedApp, op, { headers });
        assert.deepEqual(res.body, example);
      });

      test('its mock file equals the success example of the contract', () => {
        const file = fileURLToPath(
          new URL(`../src/modules/${op.tag}/mocks/${op.operationId}.json`, import.meta.url),
        );
        assert.ok(existsSync(file), `src/modules/${op.tag}/mocks/${op.operationId}.json exists`);
        assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')), example);
      });
    }

    for (const { name, value } of constrainedPathParametersOf(op)) {
      test(`answers 400 VALIDATION_ERROR when the path parameter {${name}} is not valid`, async () => {
        const res = await send(restrictedApp, op, { headers, pathValues: { [name]: value } });
        assertErrorBody(res, 400, 'VALIDATION_ERROR');
        assert.deepEqual(res.body.details.issues.map((issue) => issue.path), [name]);
        // docs/api-conventions.md (section 5) makes this a 400 for every
        // operation, so the contract must list it.
        assert.ok(op.operation.responses['400'], `${title(op)} documents the 400 response`);
      });
    }

    if (isListOperation(op)) {
      test('returns the { items, page, limit, total } envelope and reflects page and limit', async () => {
        const first = await send(validatedApp, op, { headers });
        assert.deepEqual(Object.keys(first.body).sort(), ['items', 'limit', 'page', 'total']);
        assert.ok(Array.isArray(first.body.items));
        assert.equal(first.body.page, 1);
        assert.equal(first.body.limit, 20);
        assert.ok(Number.isInteger(first.body.total) && first.body.total >= first.body.items.length);

        responseErrors.length = 0;
        const second = await send(validatedApp, op, { headers, query: '?page=2&limit=1' });
        assert.equal(second.status, 200, JSON.stringify(second.body));
        assert.deepEqual(schemaViolations(op), [], 'response schema violations');
        assert.equal(second.body.page, 2);
        assert.equal(second.body.limit, 1);
        assert.equal(second.body.total, first.body.total);
        // The first page holds every item, so page 2 of size 1 is its second item.
        assert.ok(first.body.items.length < 20);
        assert.deepEqual(second.body.items, first.body.items.slice(1, 2));
      });
    }

    if (op.role === 'public') {
      test('is public: it answers without a token', async () => {
        const res = await send(validatedApp, op);
        assert.equal(res.status, successOf(op).status);
      });
    } else {
      test('answers 401 UNAUTHORIZED without a token', async () => {
        responseErrors.length = 0;
        const res = await send(validatedApp, op, { withBody: false });
        assertErrorBody(res, 401, 'UNAUTHORIZED');
        assert.equal(res.body.details, null);
        assert.deepEqual(responseErrors, [], 'response schema violations');
      });

      test(`requires the permission ${op.permission}`, async () => {
        const res = await send(restrictedApp, op, { headers: bearer(NO_PERMISSION_ROLE) });
        assertErrorBody(res, 403, 'FORBIDDEN');
        assert.deepEqual(res.body.details, { permission: op.permission });
      });
    }

    if (op.role === 'admin') {
      test('answers 403 FORBIDDEN with a user token', async () => {
        responseErrors.length = 0;
        const res = await send(validatedApp, op, { headers: bearer('user') });
        assertErrorBody(res, 403, 'FORBIDDEN');
        assert.deepEqual(res.body.details, { permission: op.permission });
        assert.deepEqual(responseErrors, [], 'response schema violations');
      });
    }
  });
}

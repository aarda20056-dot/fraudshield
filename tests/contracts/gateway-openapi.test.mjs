// Contract checks for contracts/openapi/gateway.yaml (K2-01).
// Structural OpenAPI validity and example-vs-schema checks are done by
// `npm run lint:openapi`; this file checks the project rules on top of that:
// docs/decisions.md §3 operations, ownership, roles, permissions, enums,
// pagination and the tables in docs/api-conventions.md. The expected
// operations, owners and enum values are read from the documents themselves,
// so a change in decisions.md or enums.md fails here until the contract follows.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load } from 'js-yaml';

const root = new URL('../../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

const spec = load(read('contracts/openapi/gateway.yaml'));
const conventions = read('docs/api-conventions.md');
const decisions = read('docs/decisions.md');
const enumsDoc = read('docs/enums.md');

const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

// docs/decisions.md §3: one table row per group, written as
//   | group | METHOD /path {body}; METHOD, METHOD /path; METHOD /a, /b | owner |
// A method list applies to every path of its segment; request bodies, notes
// in parentheses and query strings are dropped and :id becomes {id}.
const parseDecisionsRest = (text) => {
  const section = text.split(/^## /m).find((part) => part.startsWith('3. REST'));
  assert.ok(section, 'decisions.md has a "## 3. REST" section');
  const groups = {};
  const owners = {};
  for (const line of section.split('\n')) {
    const row = /^\| ([a-z]+)(?: \([^)]*\))? \| (.+) \| (Kişi \d)[^|]*\|$/.exec(line.trim());
    if (!row) continue;
    const [, group, cell, owner] = row;
    owners[group] = owner;
    groups[group] = cell
      .replace(/\{[^}]*\}/g, '')
      .replace(/\([^)]*\)/g, '')
      .split(';')
      .flatMap((segment) => {
        const methods = segment.match(/\b(GET|POST|PUT|PATCH|DELETE)\b/g) ?? [];
        const paths = segment.match(/\/[^\s,;?]+/g) ?? [];
        return paths.flatMap((path) => methods.map((method) => `${method} ${path.replace(/:(\w+)/g, '{$1}')}`));
      });
  }
  return { groups, owners };
};
const { groups: DECISIONS_OPERATIONS, owners: OWNER_BY_TAG } = parseDecisionsRest(decisions);
const ADMIN_ONLY_TAGS = new Set(['stats', 'admin']);
// Tags whose operations are still placeholders (x-status: draft). Empty since K3-02
// completed family and notifications.
const DRAFT_TAGS = new Set();
const CORE_TAGS = new Set(['auth', 'messages', 'complaints', 'family', 'notifications']);
const PUBLIC_OPERATIONS = new Set(['POST /auth/register', 'POST /auth/login', 'POST /auth/refresh', 'POST /auth/logout']);
const PAGINATED_OPERATIONS = new Set([
  'GET /users/me/devices', 'GET /messages', 'GET /complaints', 'GET /family-alerts',
  'GET /notifications', 'GET /education-contents', 'GET /admin/feedback',
]);

// docs/enums.md: first cell of the table row that defines each schema's values.
const ENUM_ROWS = {
  Label: /^`label`/,
  RiskLevel: /^`riskLevel`/,
  Channel: /^`channel`/,
  Verdict: /^`verdict`/,
  LinkSource: /^`source`/,
  StepName: /^`steps\[\]\.name`/,
  AppRole: /^Uygulama rolü/,
  ComplaintStatus: /^`complaints\.status`/,
  FeedbackStatus: /^`user_feedback\.status`/,
  MembershipRole: /^Üyelik rolü/,
  EventType: /^`eventType`/,
};

const operations = Object.entries(spec.paths).flatMap(([path, item]) =>
  METHODS.filter((m) => item[m]).map((m) => ({ key: `${m.toUpperCase()} ${path}`, path, method: m, op: item[m] })),
);

const deref = (node) => {
  let current = node;
  while (current && current.$ref) {
    const parts = current.$ref.replace(/^#\//, '').split('/');
    current = parts.reduce((acc, part) => acc[part], spec);
  }
  return current;
};

// Merge allOf branches so property sets can be compared.
const flatten = (schema) => {
  const s = deref(schema);
  if (!s.allOf) return s;
  return s.allOf.map(flatten).reduce(
    (acc, part) => ({
      ...acc,
      ...part,
      properties: { ...(acc.properties || {}), ...(part.properties || {}) },
      required: [...new Set([...(acc.required || []), ...(part.required || [])])],
    }),
    {},
  );
};

const mediaExamples = (media) => {
  if (!media) return [];
  if (media.example !== undefined) return [media.example];
  return Object.values(media.examples || {}).map((e) => deref(e).value);
};

const markdownRows = (text, firstCellPattern) =>
  text
    .split('\n')
    .filter((line) => line.startsWith('|'))
    .map((line) => line.split('|').slice(1, -1).map((cell) => cell.trim()))
    .filter((cells) => firstCellPattern.test(cells[0]));

test('contains exactly the 35 operations of decisions.md §3', () => {
  assert.deepEqual(Object.keys(DECISIONS_OPERATIONS), ['auth', 'messages', 'complaints', 'family', 'notifications', 'stats', 'education', 'admin']);
  const expected = Object.values(DECISIONS_OPERATIONS).flat().sort();
  const actual = operations.map((o) => o.key).sort();
  assert.equal(expected.length, 35);
  assert.deepEqual(actual, expected);
});

test('every operation sits under the tag of its decisions.md group', () => {
  for (const [tag, keys] of Object.entries(DECISIONS_OPERATIONS)) {
    for (const key of keys) {
      const { op } = operations.find((o) => o.key === key);
      assert.deepEqual(op.tags, [tag], key);
    }
  }
  assert.deepEqual(spec.tags.map((t) => t.name), Object.keys(DECISIONS_OPERATIONS));
});

test('base path is /api/v1 and /health is not an operation', () => {
  assert.equal(spec.openapi, '3.0.3');
  assert.equal(spec.servers[0].url, '/api/v1');
  for (const path of Object.keys(spec.paths)) {
    assert.ok(!path.startsWith('/api/'), `${path} must be relative to the server url`);
    assert.notEqual(path, '/health');
  }
});

test('operationIds are unique and every operation has an owner and a role', () => {
  const ids = operations.map((o) => o.op.operationId);
  assert.equal(new Set(ids).size, ids.length, 'duplicate operationId');
  for (const { key, op } of operations) {
    const tag = op.tags[0];
    assert.equal(op['x-owner'], OWNER_BY_TAG[tag], `${key} x-owner`);
    const expectedRole = PUBLIC_OPERATIONS.has(key) ? 'public' : ADMIN_ONLY_TAGS.has(tag) ? 'admin' : 'user';
    assert.equal(op['x-role'], expectedRole, `${key} x-role`);
  }
});

test('public operations skip auth; protected ones carry a <module>:<action> permission', () => {
  assert.deepEqual(spec.security, [{ bearerAuth: [] }]);
  for (const { key, op } of operations) {
    if (PUBLIC_OPERATIONS.has(key)) {
      assert.deepEqual(op.security, [], `${key} must be public`);
      assert.equal(op['x-permission'], undefined, `${key} must not need a permission`);
      continue;
    }
    assert.equal(op.security, undefined, `${key} must inherit bearerAuth`);
    const tag = op.tags[0];
    assert.match(op['x-permission'], new RegExp(`^${tag}:[a-z]+(-[a-z]+)*$`), `${key} x-permission`);
    assert.ok(op.responses['401'], `${key} must document 401`);
    assert.ok(op.responses['403'], `${key} must document 403`);
  }
});

test('operations with an id, slug or token in the path document 404', () => {
  for (const { key, path, op } of operations) {
    if (/\{(id|slug|token)\}/.test(path)) assert.ok(op.responses['404'], `${key} must document 404`);
  }
});

test('auth, messages, complaints, family and notifications are complete; no drafts are left', () => {
  for (const { key, op } of operations) {
    const tag = op.tags[0];
    if (DRAFT_TAGS.has(tag)) {
      assert.equal(op['x-status'], 'draft', `${key} should be marked draft`);
      continue;
    }
    assert.equal(op['x-status'], undefined, `${key} should not be a draft`);
    if (!CORE_TAGS.has(tag)) continue;
    if (op.requestBody) {
      const media = op.requestBody.content['application/json'];
      assert.ok(media.schema, `${key} request schema`);
      assert.ok(mediaExamples(media).length > 0, `${key} request example`);
    }
    for (const [status, response] of Object.entries(op.responses)) {
      if (status === '204') continue;
      const media = deref(response).content?.['application/json'];
      assert.ok(media?.schema, `${key} ${status} schema`);
      assert.ok(mediaExamples(media).length > 0, `${key} ${status} example`);
    }
  }
});

test('list endpoints answer with the {items, page, limit, total} envelope', () => {
  for (const key of PAGINATED_OPERATIONS) {
    const { op } = operations.find((o) => o.key === key);
    const params = (op.parameters || []).map((p) => deref(p).name);
    assert.ok(params.includes('page') && params.includes('limit'), `${key} page/limit parameters`);
    const schema = flatten(op.responses['200'].content['application/json'].schema);
    assert.deepEqual([...schema.required].sort(), ['items', 'limit', 'page', 'total'], key);
  }
});

test('shared schemas match decisions.md §3 and §13.3 field by field', () => {
  const s = spec.components.schemas;
  assert.deepEqual(s.Error.required, ['code', 'message', 'details', 'requestId']);
  assert.deepEqual(Object.keys(s.AnalysisResult.properties), [
    'id', 'label', 'riskScore', 'riskLevel', 'modelVersion', 'triggers', 'links',
    'recommendations', 'familyNotified', 'steps', 'createdAt',
  ]);
  assert.deepEqual(Object.keys(s.Trigger.properties), ['term', 'category', 'weight']);
  assert.deepEqual(Object.keys(s.LinkResult.properties), ['url', 'verdict', 'source', 'warning']);
  assert.deepEqual(s.LinkResult.required, ['url', 'verdict', 'source'], 'warning comes only with an address rule');
  assert.deepEqual(Object.keys(s.Step.properties), ['name', 'durationMs']);
  assert.deepEqual(Object.keys(s.AnalyzeRequest.properties), ['text', 'sender', 'channel']);
  assert.deepEqual(Object.keys(s.FeedbackRequest.properties), ['isCorrect', 'suggestedLabel', 'note']);
  assert.deepEqual(Object.keys(s.CreateComplaintRequest.properties), ['messageId']);
  assert.deepEqual(Object.keys(s.RefreshTokenRequest.properties), ['refreshToken']);
  assert.deepEqual(Object.keys(s.UserPreferences.properties), ['notifications', 'shareMessageText']);
  assert.deepEqual(Object.keys(s.NotificationPreferences.properties), ['email', 'inApp', 'shareMessageText']);
  assert.deepEqual(Object.keys(flatten(s.ComplaintDetail).properties), [
    'id', 'messageId', 'complaintNo', 'reportedNumber', 'category', 'status', 'statusHistory',
    'createdAt', 'updatedAt', 'rawSoapEnvelope',
  ]);
  assert.deepEqual(Object.keys(s.RawSoapEnvelope.properties), ['request', 'response']);
  assert.equal(s.Complaint.properties.rawSoapEnvelope, undefined, 'list items must not carry the SOAP envelope');
  assert.deepEqual(Object.keys(s.Health.properties), ['status', 'modes', 'modelVersion', 'services']);
  assert.deepEqual(Object.keys(s.Health.properties.modes.properties), ['modelBackend', 'safeBrowsingMode']);
  assert.deepEqual(Object.keys(s.Health.properties.services.properties), [
    'mongo', 'mlService', 'linkCheck', 'notification', 'complaintSoap',
  ]);
});

test('enum values match docs/enums.md', () => {
  for (const [name, firstCell] of Object.entries(ENUM_ROWS)) {
    const rows = markdownRows(enumsDoc, firstCell);
    assert.equal(rows.length, 1, `${name}: exactly one row in enums.md`);
    const values = [...rows[0][1].matchAll(/`([^`]+)`/g)].map((match) => (match[1] === 'null' ? null : match[1]));
    assert.ok(values.length > 0, `${name}: values listed in enums.md`);
    assert.deepEqual(spec.components.schemas[name].enum, values, name);
  }
});

test('analyze and complaints document their downstream failure responses', () => {
  const analyze = operations.find((o) => o.key === 'POST /messages/analyze').op;
  const codeOf = (response) => mediaExamples(deref(response).content['application/json']).map((e) => e.code);
  assert.deepEqual(codeOf(analyze.responses['503']), ['ML_UNAVAILABLE']);
  assert.deepEqual(codeOf(analyze.responses['504']), ['ML_TIMEOUT']);
  const samples = mediaExamples(analyze.responses['200'].content['application/json']);
  assert.deepEqual(samples.map((r) => `${r.label}/${r.riskLevel}`), ['fraud/high', 'normal/low']);

  const create = operations.find((o) => o.key === 'POST /complaints').op;
  assert.deepEqual(codeOf(create.responses['409']), ['COMPLAINT_ALREADY_EXISTS']);
  assert.deepEqual(codeOf(create.responses['502']), ['COMPLAINT_SERVICE_UNAVAILABLE', 'COMPLAINT_FAULT']);
  assert.deepEqual(codeOf(create.responses['504']), ['COMPLAINT_SERVICE_TIMEOUT']);
});

test('every error code used in the contract is listed in api-conventions.md with the same status', () => {
  const table = new Map(markdownRows(conventions, /^`[A-Z][A-Z0-9_]+`$/).map((c) => [c[0].replace(/`/g, ''), Number(c[1])]));
  assert.ok(table.has('ML_UNAVAILABLE') && table.has('COMPLAINT_SERVICE_UNAVAILABLE'));
  const responses = [
    ...operations.flatMap(({ op }) => Object.entries(op.responses)),
    ...Object.entries(spec.components.responses).map(([, r]) => [null, r]),
  ];
  let seen = 0;
  for (const [status, response] of responses) {
    const media = deref(response).content?.['application/json'];
    for (const example of mediaExamples(media)) {
      if (!example || typeof example.code !== 'string') continue;
      seen += 1;
      assert.ok(table.has(example.code), `${example.code} missing from api-conventions.md`);
      if (status) assert.equal(table.get(example.code), Number(status), `${example.code} status`);
    }
  }
  assert.ok(seen > 15, 'error examples should be checked');
});

test('the permission table in api-conventions.md matches the contract', () => {
  const rows = markdownRows(conventions, /^`[a-z]+:[a-z-]+`$/);
  const table = new Map(rows.map((c) => [c[0].replace(/`/g, ''), { user: c[2] === '✓', admin: c[3] === '✓' }]));
  const fromSpec = new Map();
  for (const { op } of operations) {
    if (!op['x-permission']) continue;
    fromSpec.set(op['x-permission'], { user: op['x-role'] === 'user', admin: true });
  }
  assert.deepEqual([...table.keys()].sort(), [...fromSpec.keys()].sort());
  for (const [permission, roles] of fromSpec) assert.deepEqual(table.get(permission), roles, permission);
  assert.equal(table.size, 26);
});

test('no component is left unused except the /health schemas', () => {
  const text = JSON.stringify(spec.paths) + JSON.stringify(spec.components);
  for (const kind of ['schemas', 'responses', 'parameters']) {
    for (const name of Object.keys(spec.components[kind])) {
      if (kind === 'schemas' && (name === 'Health' || name === 'ServiceState')) continue;
      assert.ok(text.includes(`"#/components/${kind}/${name}"`), `${kind}/${name} is unused`);
    }
  }
});

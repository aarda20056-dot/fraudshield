// Roles: the two repositories, the contract-derived fallback and the manual
// mongosh seed script. All of them must agree with the permission table in
// docs/api-conventions.md. No MongoDB is involved: the driver's Db and the
// mongosh globals are replaced by small fakes.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { permissionsByRoleFromContract } from '../src/lib/openapi.js';
import { createMongoRolesRepository, createStaticRolesRepository } from '../src/lib/rolesRepository.js';
import { loadContract, readPermissionTable } from './helpers.js';

const table = readPermissionTable();
const sorted = (list) => [...list].sort();

test('the documented permission table has 26 permissions, 21 of them for the user role', () => {
  assert.equal(table.admin.length, 26);
  assert.equal(table.user.length, 21);
  assert.equal(new Set(table.admin).size, 26);
  for (const permission of table.user) assert.ok(table.admin.includes(permission));
  assert.deepEqual(
    sorted(table.admin.filter((permission) => !table.user.includes(permission))),
    ['admin:read-feedback', 'admin:read-settings', 'admin:review-feedback', 'admin:update-settings', 'stats:read'],
  );
});

test('the static repository returns a copy of the list, or null for an unknown role', async () => {
  const repository = createStaticRolesRepository({ user: ['a:b'] });
  const permissions = await repository.getPermissions('user');
  assert.deepEqual(permissions, ['a:b']);
  permissions.push('x:y');
  assert.deepEqual(await repository.getPermissions('user'), ['a:b']);
  assert.equal(await repository.getPermissions('admin'), null);
  assert.equal(await repository.getPermissions('toString'), null);

  const fromMap = createStaticRolesRepository(new Map([['admin', ['c:d']]]));
  assert.deepEqual(await fromMap.getPermissions('admin'), ['c:d']);
});

test('the mongo repository reads { name, permissions } from the roles collection', async () => {
  const calls = [];
  const documents = {
    user: { permissions: ['messages:analyze', 'messages:list'] },
    broken: { permissions: 'messages:analyze' },
    mixed: { permissions: ['stats:read', 42, null] },
  };
  const db = {
    collection(name) {
      calls.push(['collection', name]);
      return {
        async findOne(filter, options) {
          calls.push(['findOne', filter, options]);
          return documents[filter.name] ?? null;
        },
      };
    },
  };
  const repository = createMongoRolesRepository(db);

  assert.deepEqual(await repository.getPermissions('user'), ['messages:analyze', 'messages:list']);
  assert.deepEqual(calls[0], ['collection', 'roles']);
  assert.deepEqual(calls[1], [
    'findOne',
    { name: 'user' },
    { projection: { _id: 0, permissions: 1 }, maxTimeMS: 2_000 },
  ]);

  assert.equal(await repository.getPermissions('ghost'), null);
  assert.deepEqual(await repository.getPermissions('broken'), []);
  assert.deepEqual(await repository.getPermissions('mixed'), ['stats:read']);
});

test('the mongo repository bounds the execution time of every read', async () => {
  const options = [];
  const db = {
    collection: () => ({
      async findOne(filter, findOptions) {
        options.push(findOptions);
        return null;
      },
    }),
  };
  await createMongoRolesRepository(db).getPermissions('user');
  await createMongoRolesRepository(db, { timeoutMs: 500 }).getPermissions('user');
  assert.deepEqual(options.map((entry) => entry.maxTimeMS), [2_000, 500]);
});

test('the roles implied by the contract equal the documented table', () => {
  const fromContract = permissionsByRoleFromContract(loadContract());
  assert.deepEqual(sorted(fromContract.user), sorted(table.user));
  assert.deepEqual(sorted(fromContract.admin), sorted(table.admin));
});

test('the mongosh seed script upserts exactly the documented permissions', () => {
  const source = readFileSync(new URL('../scripts/seed-dev-roles.mongosh.js', import.meta.url), 'utf8');
  const updates = [];
  const printed = [];
  const db = {
    getCollection(name) {
      return {
        updateOne(filter, update, options) {
          updates.push({ collection: name, filter, update, options });
          return { upsertedCount: 1 };
        },
      };
    },
  };
  vm.runInNewContext(source, { db, print: (line) => printed.push(line), Date });

  assert.equal(updates.length, 2);
  assert.equal(printed.length, 2);
  for (const { collection, filter, update, options } of updates) {
    assert.equal(collection, 'roles');
    assert.equal(options.upsert, true);
    assert.deepEqual(Object.keys(update).sort(), ['$set', '$setOnInsert']);
    assert.deepEqual(Object.keys(update.$set), ['permissions']);
    assert.ok(update.$setOnInsert.createdAt instanceof Date);
    assert.ok(['user', 'admin'].includes(filter.name));
    assert.deepEqual(sorted(Array.from(update.$set.permissions)), sorted(table[filter.name]), filter.name);
  }
  assert.deepEqual(updates.map((entry) => entry.filter.name).sort(), ['admin', 'user']);
});

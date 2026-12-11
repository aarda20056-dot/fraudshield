// Upserts the "user" and "admin" role documents that requirePermission reads.
// Development aid until the real seed (packages/db-models, K4-05) lands; the
// lists equal the permission table in docs/api-conventions.md, section 4
// (gateway/test/roles.test.js fails when they drift apart).
//
// Run manually against the fraudshield database:
//   mongosh "<MONGO_URI>" gateway/scripts/seed-dev-roles.mongosh.js
//
// It only touches the two role documents and is safe to run again.

const USER_PERMISSIONS = [
  'auth:read-profile',
  'auth:update-profile',
  'auth:list-devices',
  'messages:analyze',
  'messages:list',
  'messages:read',
  'messages:feedback',
  'complaints:create',
  'complaints:list',
  'complaints:read',
  'family:create-group',
  'family:read-group',
  'family:invite',
  'family:accept-invite',
  'family:remove-member',
  'family:read-alerts',
  'notifications:list',
  'notifications:mark-read',
  'notifications:read-preferences',
  'notifications:update-preferences',
  'education:read',
];

const ADMIN_ONLY_PERMISSIONS = [
  'stats:read',
  'admin:read-feedback',
  'admin:review-feedback',
  'admin:read-settings',
  'admin:update-settings',
];

const ROLES = [
  { name: 'user', permissions: USER_PERMISSIONS },
  { name: 'admin', permissions: [...USER_PERMISSIONS, ...ADMIN_ONLY_PERMISSIONS] },
];

for (const role of ROLES) {
  const result = db.getCollection('roles').updateOne(
    { name: role.name },
    { $set: { permissions: role.permissions }, $setOnInsert: { createdAt: new Date() } },
    { upsert: true },
  );
  print(
    `roles.${role.name}: ${role.permissions.length} permissions ` +
      `(${result.upsertedCount ? 'inserted' : 'updated'})`,
  );
}

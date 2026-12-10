// Role -> permission list lookups for requirePermission.
// Both repositories expose the same interface:
//   getPermissions(roleName) -> Promise<string[] | null>   (null: unknown role)
//
// The document shape is the one of the roles collection in
// docs/mongo-design.md (a user is linked to its role by name):
//   { name: 'user' | 'admin', permissions: ['<module>:<action>', ...], createdAt }

export const ROLES_COLLECTION = 'roles';
export const DEFAULT_ROLES_READ_TIMEOUT_MS = 2_000;

/**
 * Reads roles from MongoDB. `db` is a `Db` instance of the official driver.
 * `timeoutMs` is sent as maxTimeMS, the server-side limit of the query. The
 * waits around it (server selection, pool, socket) are bounded by the client
 * options in server.js, and requirePermission stops waiting on its own timer,
 * so a stalled connection ends as a 503 and never as a request left open.
 */
export function createMongoRolesRepository(db, { timeoutMs = DEFAULT_ROLES_READ_TIMEOUT_MS } = {}) {
  const collection = db.collection(ROLES_COLLECTION);
  return {
    async getPermissions(roleName) {
      const role = await collection.findOne(
        { name: roleName },
        { projection: { _id: 0, permissions: 1 }, maxTimeMS: timeoutMs },
      );
      if (!role) return null;
      return Array.isArray(role.permissions) ? role.permissions.filter((p) => typeof p === 'string') : [];
    },
  };
}

/**
 * In-memory repository for tests and for local runs without MongoDB.
 * `map` is `{ roleName: [permission, ...] }` or a Map with the same content.
 */
export function createStaticRolesRepository(map) {
  const roles = new Map(map instanceof Map ? map : Object.entries(map));
  return {
    async getPermissions(roleName) {
      const permissions = roles.get(roleName);
      return permissions ? [...permissions] : null;
    },
  };
}

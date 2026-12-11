// Module registry: the only place that knows which modules exist.
//
// A module lives in src/modules/<name>/ and its index.js exports
//   createRouter(deps) -> express.Router
// Every router is mounted under /api/v1 in the order below. Module owners
// add routes and handlers inside their own folder; this file changes only
// when a whole new module is introduced.
import * as admin from './admin/index.js';
import * as auth from './auth/index.js';
import * as complaints from './complaints/index.js';
import * as education from './education/index.js';
import * as family from './family/index.js';
import * as messages from './messages/index.js';
import * as notifications from './notifications/index.js';
import * as stats from './stats/index.js';

export const API_PREFIX = '/api/v1';

/**
 * The modules in mount order: [{ name, createRouter, servesMocks }].
 * A module answers from mocks/ until its index.js exports `servesMocks = false`
 * (the contract test then stops comparing its bodies with the examples).
 */
export const registeredModules = Object.freeze(
  Object.entries({ auth, messages, complaints, family, notifications, stats, education, admin }).map(
    ([name, { createRouter, servesMocks = true }]) => {
      if (typeof createRouter !== 'function') {
        throw new Error(`src/modules/${name}/index.js must export a createRouter(deps) function`);
      }
      return Object.freeze({ name, createRouter, servesMocks });
    },
  ),
);

export const MODULE_NAMES = Object.freeze(registeredModules.map((module) => module.name));

/** Mounts every registered module on `app` under /api/v1. */
export function mountModules(app, deps, modules = registeredModules) {
  for (const { name, createRouter } of modules) {
    const router = createRouter(deps);
    if (typeof router !== 'function') {
      throw new Error(`createRouter() of module "${name}" must return an express.Router`);
    }
    app.use(API_PREFIX, router);
  }
}

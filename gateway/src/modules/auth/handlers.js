// Phase 1 handlers of the auth module: no database, no token issuing. Each
// handler answers with the contract's success status and example body
// (mocks/<operationId>.json). Real registration, login, refresh rotation and
// device tracking replace these bodies in phase 2 without changing the routes.
import getCurrentUserMock from './mocks/getCurrentUser.json' with { type: 'json' };
import listMyDevicesMock from './mocks/listMyDevices.json' with { type: 'json' };
import loginUserMock from './mocks/loginUser.json' with { type: 'json' };
import refreshTokensMock from './mocks/refreshTokens.json' with { type: 'json' };
import registerUserMock from './mocks/registerUser.json' with { type: 'json' };
import updateCurrentUserMock from './mocks/updateCurrentUser.json' with { type: 'json' };

/** Handlers keyed by operationId. */
export function createHandlers({ paginate, parsePagination }) {
  return {
    registerUser(req, res) {
      res.status(201).json(registerUserMock);
    },

    loginUser(req, res) {
      res.status(200).json(loginUserMock);
    },

    refreshTokens(req, res) {
      res.status(200).json(refreshTokensMock);
    },

    logoutUser(req, res) {
      res.status(204).end();
    },

    getCurrentUser(req, res) {
      res.status(200).json(getCurrentUserMock);
    },

    updateCurrentUser(req, res) {
      res.status(200).json(updateCurrentUserMock);
    },

    listMyDevices(req, res) {
      const { items, total } = listMyDevicesMock;
      res.status(200).json(paginate(items, { ...parsePagination(req.query), total }));
    },
  };
}

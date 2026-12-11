// Phase 1 handlers of the family module: no database, no notification call.
// Each handler answers with the contract's success status and the body in
// mocks/<operationId>.json, which equals the contract's success example
// (K3-02). The real handlers come with K3-07 and K3-09.
import acceptFamilyInviteMock from './mocks/acceptFamilyInvite.json' with { type: 'json' };
import createFamilyGroupMock from './mocks/createFamilyGroup.json' with { type: 'json' };
import getMyFamilyGroupsMock from './mocks/getMyFamilyGroups.json' with { type: 'json' };
import inviteFamilyMemberMock from './mocks/inviteFamilyMember.json' with { type: 'json' };
import listFamilyAlertsMock from './mocks/listFamilyAlerts.json' with { type: 'json' };

/** Handlers keyed by operationId. */
export function createHandlers({ paginate, parsePagination }) {
  return {
    createFamilyGroup(req, res) {
      res.status(201).json(createFamilyGroupMock);
    },

    getMyFamilyGroups(req, res) {
      res.status(200).json(getMyFamilyGroupsMock);
    },

    inviteFamilyMember(req, res) {
      res.status(201).json(inviteFamilyMemberMock);
    },

    acceptFamilyInvite(req, res) {
      res.status(200).json(acceptFamilyInviteMock);
    },

    removeFamilyMember(req, res) {
      res.status(204).end();
    },

    listFamilyAlerts(req, res) {
      const { items, total } = listFamilyAlertsMock;
      res.status(200).json(paginate(items, { ...parsePagination(req.query), total }));
    },
  };
}

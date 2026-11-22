// One MSW node server for all tests (shared mocks from @roofit/contracts). Tests may add overrides with server.use().
import { handlers } from '@roofit/contracts/mocks';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

// Facade routes are outside OpenAPI on purpose, so the contract mocks do not have them. 404 = no saved
// facade, which every caller treats as "draw the plain LOD2 model".
const noFacade = () => new HttpResponse(null, { status: 404 });
const outsideContract = [
  http.get('*/api/v1/roof-requests/:requestId/facade', noFacade),
  http.post('*/api/v1/roof-requests/:requestId/facade', noFacade),
  http.get('*/api/v1/admin/roof-requests/:requestId/facade', noFacade),
  http.get('*/api/v1/buildings/:buildingId/known-appearance', noFacade),
];

export const server = setupServer(...handlers, ...outsideContract);

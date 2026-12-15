// One MSW node server for all tests. It has no shared handlers: each test adds what it needs with server.use().
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

// Facade routes are outside OpenAPI on purpose. 404 = no saved facade, which every caller treats as
// "draw the plain LOD2 model".
const noFacade = () => new HttpResponse(null, { status: 404 });
const outsideContract = [
  http.get('*/api/v1/roof-requests/:requestId/facade', noFacade),
  http.post('*/api/v1/roof-requests/:requestId/facade', noFacade),
  http.get('*/api/v1/admin/roof-requests/:requestId/facade', noFacade),
];

export const server = setupServer(...outsideContract);

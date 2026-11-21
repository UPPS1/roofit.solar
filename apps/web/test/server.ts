// One MSW node server for all tests (shared mocks from @roofit/contracts). Tests may add overrides with server.use().
import { handlers } from '@roofit/contracts/mocks';
import { setupServer } from 'msw/node';

export const server = setupServer(...handlers);

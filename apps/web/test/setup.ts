// Vitest setup: jest-dom matchers + the shared MSW handlers (same mocks as the browser, FE-0.5).
import '@testing-library/jest-dom/vitest';
import { mockControl } from '@roofit/contracts/mocks';
import { cleanup } from '@testing-library/react';
import { afterAll, afterEach, beforeAll } from 'vitest';
import { server } from './server';

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  cleanup();
  server.resetHandlers();
  mockControl.reset();
});
afterAll(() => server.close());

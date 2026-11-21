// Loaded only in mock mode (dynamic import), so MSW and fixtures never reach production bundles.
import { handlers } from '@roofit/contracts/mocks';
import { setupWorker } from 'msw/browser';
import { applyScenarioFromUrl } from './config';

let started: Promise<unknown> | null = null;

export function startMocking(): Promise<unknown> {
  applyScenarioFromUrl();
  started ??= setupWorker(...handlers).start({
    onUnhandledRequest: 'bypass',
    quiet: true,
    serviceWorker: { url: '/mockServiceWorker.js' },
  });
  return started;
}

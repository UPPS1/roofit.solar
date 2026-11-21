import { defineConfig, devices } from '@playwright/test';

// Playwright against the mock-mode frontend (FE-0.5). `pnpm --filter @roofit/web e2e:mock`.
const PORT = 3100;

export default defineConfig({
  testDir: './e2e-mock',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    locale: 'et-EE',
    timezoneId: 'Europe/Tallinn',
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    command: `pnpm exec cross-env NEXT_PUBLIC_API_MOCK=1 next dev --port ${PORT}`,
    url: `http://localhost:${PORT}/dev/ui`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});

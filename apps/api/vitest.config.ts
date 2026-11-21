import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // creates the test database and applies the migrations (BE-2.3)
    globalSetup: ['./test/global-setup.ts'],
    // One test file at a time: the flow and layout tests commit real rows through the app's own
    // connection (they cannot be rolled back), and the repository tests count rows. In parallel
    // they saw each other's rows (BE-6.3).
    fileParallelism: false,
  },
});

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // creates the test database and applies the migrations (BE-2.3)
    globalSetup: ['./test/global-setup.ts'],
  },
});

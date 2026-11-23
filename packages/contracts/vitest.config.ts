import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    // The mocks accept the staff login only in Vitest, with this password (src/mocks/handlers.ts).
    env: { MOCK_STAFF_PASSWORD: 'password123' },
  },
});

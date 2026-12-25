import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    include: [
      'tests/integration/notification-email.test.ts',
      'tests/integration/notification-emails.integration.test.ts',
      'tests/integration/notification-ticket-email.integration.test.ts',
    ],
    fileParallelism: false,
    testTimeout: 15000,
    hookTimeout: 30000,
  },
});

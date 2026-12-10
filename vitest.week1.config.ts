import { defineConfig } from 'vitest/config';
import base from './vitest.config.ts';

// Explicitly includes real PostgreSQL/Mailpit tests. Never skip on DB failure.
export default defineConfig({
  ...base,
  test: {
    ...base.test,
    exclude: [],
    fileParallelism: false,
    testTimeout: 15000,
    hookTimeout: 30000,
    coverage: {
      ...base.test?.coverage,
      reportsDirectory: 'coverage/week1',
    },
  },
});

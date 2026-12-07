import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    env: {
      NODE_ENV: 'test',
      DATABASE_URL:
        process.env.DATABASE_URL ||
        'postgresql://test:test@localhost:5432/test',
      LOG_LEVEL: 'silent',
    },
    coverage: {
      provider: 'v8',
      include: ['services/*/src/**/*.ts', 'packages/contracts/src/**/*.ts'],
      exclude: ['services/*/src/server.ts'],
      reporter: ['text', 'html', 'lcov'],
    },
  },
});

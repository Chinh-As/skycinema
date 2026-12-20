import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    exclude: ['tests/integration/**'],
    env: {
      NODE_ENV: 'test',
      DATABASE_URL: 'postgresql://test:test@localhost:5432/test',
      JWT_ACCESS_SECRET: 'test-jwt-access-secret-at-least-32-bytes',
      JWT_ACCESS_TTL_SECONDS: '900',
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

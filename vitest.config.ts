import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./apps/web/src', import.meta.url)),
    },
  },
  test: {
    include: ['tests/**/*.test.{ts,tsx}'],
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
      include: [
        'services/*/src/**/*.{ts,tsx}',
        'packages/contracts/src/**/*.ts',
      ],
      exclude: ['services/*/src/server.ts'],
      reporter: ['text-summary', 'lcovonly'],
      thresholds: {
        statements: 60,
        lines: 60,
        functions: 55,
        branches: 50,
      },
    },
  },
});

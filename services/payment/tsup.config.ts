import { defineConfig } from 'tsup';
export default defineConfig({
  entry: ['src/server.ts'],
  format: ['esm'],
  platform: 'node',
  target: 'node22',
  outDir: 'dist',
  noExternal: [/^@skycinema\/contracts(?:\/.*)?$/, '@skycinema/service-kit'],
  external: ['redis', 'rate-limit-redis'],
});

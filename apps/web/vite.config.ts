import { defineConfig, loadEnv } from 'vite';
import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import vercel from './vercel.json' with { type: 'json' };

// HTTP requests use the Vercel rewrite. WebSocket upgrades need the Core origin.
const apiRewrite = vercel.rewrites.find(
  ({ source }) => source === '/api/:path*',
);
const seatProxyOrigin =
  process.env.VERCEL === '1' && apiRewrite
    ? new URL(apiRewrite.destination).origin
    : '';

export default defineConfig(({ mode }) => {
  const env = loadEnv(
    mode,
    fileURLToPath(new URL('.', import.meta.url)),
    'CORE_',
  );
  const coreProxyTarget =
    process.env.CORE_PROXY_TARGET ||
    env.CORE_PROXY_TARGET ||
    'http://localhost:3001';
  return {
    define: {
      'import.meta.env.SEAT_PROXY_ORIGIN': JSON.stringify(seatProxyOrigin),
    },
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: {
      port: 5173,
      proxy: {
        '/api': { target: coreProxyTarget, changeOrigin: true, ws: true },
        '/share/': { target: coreProxyTarget, changeOrigin: true },
      },
    },
  };
});

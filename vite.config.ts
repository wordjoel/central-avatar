import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath } from 'node:url';

const rootDir = fileURLToPath(new URL('.', import.meta.url));
const apiTarget = process.env.API_PROXY_TARGET ?? 'http://127.0.0.1:8787';

// Hosts extras permitidos para o servidor de desenvolvimento (ex.: preview remoto).
// Configurado por variável de ambiente para não gravar hostnames temporários no repositório.
const extraAllowedHosts = (process.env.DEV_ALLOWED_HOSTS ?? '')
  .split(',')
  .map((host) => host.trim())
  .filter(Boolean);

export default defineConfig({
  root: 'web',
  plugins: [react()],
  resolve: {
    alias: {
      '@shared': `${rootDir}shared`,
      '@contracts': `${rootDir}packages/api-contracts/src`,
    },
  },
  build: {
    outDir: `${rootDir}dist`,
    emptyOutDir: true,
    sourcemap: false,
  },
  server: {
    host: '0.0.0.0',
    port: 3000,
    strictPort: true,
    allowedHosts: extraAllowedHosts.length > 0 ? extraAllowedHosts : undefined,
    proxy: {
      '/api': {
        target: apiTarget,
        changeOrigin: false,
      },
    },
  },
});

import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// `npm run build` outputs the site to ./dist, which server.js serves.
// In dev, API calls are proxied to the Node server (npm run dev:server).
export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(import.meta.dirname, 'index.html'),
        admin: resolve(import.meta.dirname, 'admin.html'),
        monitor: resolve(import.meta.dirname, 'monitor.html'),
        agreement: resolve(import.meta.dirname, 'agreement.html'),
      },
    },
  },
  server: { proxy: { '/api': 'http://localhost:3000' } },
});

import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';

/** Stamps a unique build ID into dist/sw.js on every production build so installed PWAs auto-detect updates and purge old caches. */
function stampServiceWorkerVersion(): Plugin {
  return {
    name: 'stamp-sw-version',
    apply: 'build',
    closeBundle() {
      const swPath = path.resolve(__dirname, 'dist/sw.js');
      if (!fs.existsSync(swPath)) return;
      const buildId = Date.now().toString(36);
      const src = fs.readFileSync(swPath, 'utf8');
      fs.writeFileSync(swPath, src.replace(/__PWA_BUILD_ID__/g, buildId), 'utf8');
    },
  };
}

export default defineConfig({
  plugins: [react(), stampServiceWorkerVersion()],
  resolve: {
    alias: {
      '@mahjong/shared': path.resolve(__dirname, '../shared/src/index.ts'),
    },
  },
  server: {
    host: true,
    port: 5173,
    proxy: {
      '/socket.io': {
        target: 'http://localhost:3000',
        ws: true,
      },
      '/api': {
        target: 'http://localhost:3000',
      },
    },
  },
});

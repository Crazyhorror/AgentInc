import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

import { cloudflare } from "@cloudflare/vite-plugin";

// `--mode desktop` builds a plain dist/ for the local server and desktop app (no Workers bundle).
export default defineConfig(({ mode }) => ({
  plugins: mode === 'desktop' ? [react()] : [react(), cloudflare()],
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3001',
        changeOrigin: true,
      },
      '/ws': {
        target: 'ws://localhost:3001',
        ws: true,
      },
    },
  },
  build: {
    target: 'esnext',
  },
}));

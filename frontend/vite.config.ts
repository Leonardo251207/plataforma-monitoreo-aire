import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const terrain3dEntry = decodeURIComponent(
  new URL('../terrain-3d/src/index.ts', import.meta.url).pathname
).replace(/^\/([A-Za-z]:)/, '$1');

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      '@monitoreo/terrain-3d': terrain3dEntry,
    },
    dedupe: ['react', 'react-dom', 'three'],
  },
  server: {
    port: 5173,
    fs: {
      allow: ['..'],
    },
  },
});

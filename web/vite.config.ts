import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
  },
  server: {
    proxy: {
      '/version': 'http://localhost:8080',
      '/healthz': 'http://localhost:8080',
    },
  },
});

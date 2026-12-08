import { defineConfig } from 'vite';

export default defineConfig({
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
    // Vite inlines a small SVG as URL-encoded text, but the Phaser loader decodes every data: URL as base64 and fails
    assetsInlineLimit: (filePath) => (filePath.endsWith('.svg') ? false : undefined),
  },
  server: {
    proxy: {
      '/version': 'http://localhost:8080',
      '/healthz': 'http://localhost:8080',
    },
  },
});

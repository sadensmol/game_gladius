/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';

// A drawing in its own file is missing when the server is away at the moment a later screen asks for it.
// Vite's own inlining does not fit: it writes URL-encoded text, and the Phaser loader decodes every data: URL as base64.
function bundleDrawings(): Plugin {
  const drawings = new Set<string>();
  return {
    name: 'bundle-drawings',
    apply: 'build',
    enforce: 'pre',
    buildStart() {
      drawings.clear();
    },
    load: {
      filter: { id: /\.svg(?:\?url)?$/ },
      async handler(id) {
        const svg = await this.fs.readFile(id.replace(/\?url$/, ''), { encoding: 'utf8' });
        const url = `data:image/svg+xml;base64,${btoa(svg)}`;
        drawings.add(url);
        return { code: `export default ${JSON.stringify(url)}`, moduleType: 'js' };
      },
    },
    renderChunk(code, chunk) {
      if (!chunk.isEntry) return null;
      return { code: `${code}\nexport const retainedDrawings = ${JSON.stringify([...drawings].filter((url) => !code.includes(url)).sort())};`, map: null };
    },
  };
}

export default defineConfig({
  plugins: [bundleDrawings()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    chunkSizeWarningLimit: 2000,
  },
  test: {
    // the longest tests walk through many rooms and windows, and take several times longer on a busy machine
    testTimeout: 20_000,
  },
  server: {
    proxy: {
      '/version': 'http://localhost:8080',
      '/healthz': 'http://localhost:8080',
      '/meet': { target: 'http://localhost:8080', ws: true },
    },
  },
});

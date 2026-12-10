import { build } from 'vite';
import { beforeAll, describe, expect, it } from 'vitest';

const BUILD_TIMEOUT_MS = 60_000;
const LOGO_FILE = /gladius-logo-[^/]*\.png$/;
const PICTURE_FILE = /\.(svg|png|jpe?g|gif|webp|avif)$/;
const BUNDLED_DRAWING = /data:image\/svg\+xml;base64,([A-Za-z0-9+/]+=*)/g;

const DRAWINGS: Record<string, string> = import.meta.glob('./assets/images/*.svg', { query: '?raw', import: 'default', eager: true });

describe('the built game', () => {
  let fileNames: readonly string[] = [];
  let startCode = '';

  beforeAll(async () => {
    const results = [await build({ logLevel: 'silent', build: { write: false } })].flat();
    const files = results.flatMap((result) => ('output' in result ? result.output : []));
    fileNames = files.map((file) => file.fileName);
    startCode = files.map((file) => (file.type === 'chunk' && !file.isDynamicEntry ? file.code : '')).join('\n');
  }, BUILD_TIMEOUT_MS);

  it('holds every drawing of every screen in its code, in the base64 form that Phaser reads without the server (TECH-114 bug 2 AC7)', () => {
    const bundled = new Set([...startCode.matchAll(BUNDLED_DRAWING)].map(([, encoded]) => atob(encoded ?? '')));

    expect(Object.keys(DRAWINGS).length, 'drawings of the game').toBeGreaterThan(0);
    expect(
      Object.entries(DRAWINGS)
        .filter(([, svg]) => !bundled.has(svg))
        .map(([path]) => path),
      'drawings missing in the game code',
    ).toEqual([]);
  });

  it('leaves the logo of the first screen as its only picture file, so no later screen asks the server for one (TECH-114 bug 2 AC7)', () => {
    const pictureFiles = fileNames.filter((name) => PICTURE_FILE.test(name));

    expect(pictureFiles.filter((name) => !LOGO_FILE.test(name)), 'picture files besides the logo').toEqual([]);
    expect(pictureFiles, 'the logo').toHaveLength(1);
  });
});

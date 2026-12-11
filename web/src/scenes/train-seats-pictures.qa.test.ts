import { describe, expect, it } from 'vitest';

import { PASSENGERS, TRAIN_BENCHES } from '../assets';

type Picture = { readonly key: string; readonly url: string };

// a train has up to three of them, each a different one
const FEWEST_PEOPLE = 3;

const IMAGE_SVG_URLS: Record<string, string> = import.meta.glob('../assets/images/*.svg', { query: '?url', import: 'default', eager: true });
const IMAGE_SVG_TEXTS: Record<string, string> = import.meta.glob('../assets/images/*.svg', { query: '?raw', import: 'default', eager: true });

function svgText({ key, url }: Picture): string {
  const path = Object.keys(IMAGE_SVG_URLS).find((p) => IMAGE_SVG_URLS[p] === url);
  expect(path, `${key}: one of the game's own SVG pictures`).toBeDefined();
  return path === undefined ? '' : (IMAGE_SVG_TEXTS[path] ?? '');
}

describe('the pictures of the seats and the people in a train', () => {
  it('are self-contained drawings with no word, each one different (TECH-130 AC8)', () => {
    expect(PASSENGERS.length, 'people').toBeGreaterThanOrEqual(FEWEST_PEOPLE);
    const pictures: readonly Picture[] = [TRAIN_BENCHES, ...PASSENGERS];
    for (const picture of pictures) {
      const svg = svgText(picture);

      expect(svg, `${picture.key}: a drawing`).toMatch(/<svg\b[^>]*\sviewBox="/);
      expect(svg, `${picture.key}: no script, style, text, embedded image, link or event handler`).not.toMatch(
        /<(script|style|text|image|foreignObject)\b|href\s*=|@import|data:|\son\w+\s*=/i,
      );
      expect(svg.replace(/\sxmlns(:\w+)?\s*=\s*"[^"]*"/g, ''), `${picture.key}: no external URL`).not.toMatch(/https?:|\/\//i);
    }
    expect(new Set(pictures.map(svgText)).size, 'different drawings').toBe(pictures.length);
    expect(new Set(pictures.map(({ key }) => key)).size, 'different keys').toBe(pictures.length);
  });
});

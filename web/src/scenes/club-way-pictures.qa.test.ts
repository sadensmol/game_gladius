import { describe, expect, it } from 'vitest';

import { CITY_WALLPAPER, CLUB_DOOR, CLUB_DOOR_OPEN, HOUSE_DOOR, MCDONALDS, STREET_CORNER, STREET_WALLPAPER } from '../assets';

type Picture = { readonly key: string; readonly url: string };

const SIZES: readonly { readonly picture: Picture; readonly size: readonly string[] }[] = [
  { picture: CITY_WALLPAPER, size: ['800', '420'] },
  { picture: MCDONALDS, size: ['400', '280'] },
  { picture: STREET_CORNER, size: ['150', '330'] },
  { picture: CLUB_DOOR, size: ['150', '330'] },
  { picture: CLUB_DOOR_OPEN, size: ['150', '330'] },
];
// the new pictures must not be copies of these
const HOME_STREET: readonly Picture[] = [STREET_WALLPAPER, HOUSE_DOOR];

const IMAGE_SVG_URLS: Record<string, string> = import.meta.glob('../assets/images/*.svg', { query: '?url', import: 'default', eager: true });
const IMAGE_SVG_TEXTS: Record<string, string> = import.meta.glob('../assets/images/*.svg', { query: '?raw', import: 'default', eager: true });

function svgText({ key, url }: Picture): string {
  const path = Object.keys(IMAGE_SVG_URLS).find((p) => IMAGE_SVG_URLS[p] === url);
  expect(path, `${key}: one of the game's own SVG pictures`).toBeDefined();
  return path === undefined ? '' : (IMAGE_SVG_TEXTS[path] ?? '');
}

describe('the pictures of the way to the club', () => {
  it('are self-contained drawings with no word, each one different and in its size (TECH-127 AC8)', () => {
    for (const { picture, size } of SIZES) {
      const svg = svgText(picture);
      const tag = /<svg\b[^>]*>/i.exec(svg)?.[0] ?? '';

      expect([/\swidth="([^"]*)"/.exec(tag)?.[1], /\sheight="([^"]*)"/.exec(tag)?.[1]], `${picture.key}: size`).toEqual(size);
      expect(svg, `${picture.key}: no script, style, text, embedded image, link or event handler`).not.toMatch(
        /<(script|style|text|image|foreignObject)\b|href\s*=|@import|data:|\son\w+\s*=/i,
      );
      expect(svg.replace(/\sxmlns(:\w+)?\s*=\s*"[^"]*"/g, ''), `${picture.key}: no external URL`).not.toMatch(/https?:|\/\//i);
    }
    const drawings = [...SIZES.map(({ picture }) => picture), ...HOME_STREET].map(svgText);
    expect(new Set(drawings).size, 'different drawings').toBe(drawings.length);
  });
});

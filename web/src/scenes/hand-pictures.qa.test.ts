import { describe, expect, it } from 'vitest';

import {
  BED,
  BED_BLANKET,
  BED_BOY,
  BED_BOY_BLANKET,
  BED_GIRL,
  BED_GIRL_BLANKET,
  BEDSIDE_TABLE,
  BEDSIDE_TABLE_OPEN,
  BOY,
  BOY_HOME_CLOTHES,
  BOY_HOME_CLOTHES_SITTING,
  BOY_SITTING,
  GIRL,
  GIRL_HOME_CLOTHES,
  GIRL_HOME_CLOTHES_SITTING,
  GIRL_SITTING,
  HEART,
} from '../assets';

type Picture = { readonly key: string; readonly url: string };

const NEW_PICTURES: readonly { readonly picture: Picture; readonly width: number; readonly height: number }[] = [
  { picture: BEDSIDE_TABLE_OPEN, width: 110, height: 120 },
  { picture: BED_BLANKET, width: 360, height: 180 },
  { picture: BED_BOY_BLANKET, width: 360, height: 180 },
  { picture: BED_GIRL_BLANKET, width: 360, height: 180 },
  { picture: GIRL_SITTING, width: 400, height: 400 },
  { picture: GIRL_HOME_CLOTHES_SITTING, width: 400, height: 400 },
  { picture: BOY_SITTING, width: 400, height: 400 },
  { picture: BOY_HOME_CLOTHES_SITTING, width: 400, height: 400 },
  { picture: HEART, width: 60, height: 60 },
];
const OLD_PICTURES: readonly Picture[] = [BEDSIDE_TABLE, BED, BED_BOY, BED_GIRL, GIRL, GIRL_HOME_CLOTHES, BOY, BOY_HOME_CLOTHES];

const IMAGE_SVG_URLS: Record<string, string> = import.meta.glob('../assets/images/*.svg', { query: '?url', import: 'default', eager: true });
const IMAGE_SVG_TEXTS: Record<string, string> = import.meta.glob('../assets/images/*.svg', { query: '?raw', import: 'default', eager: true });

function svgText({ key, url }: Picture): string {
  const path = Object.keys(IMAGE_SVG_URLS).find((p) => IMAGE_SVG_URLS[p] === url);
  expect(path, `${key}: one of the game's own SVG pictures`).toBeDefined();
  return path === undefined ? '' : (IMAGE_SVG_TEXTS[path] ?? '');
}

describe('the pictures of the things with a hand', () => {
  it('are self-contained drawings in their sizes, each one different (AC10)', () => {
    for (const { picture, width, height } of NEW_PICTURES) {
      const svg = svgText(picture);
      const tag = /<svg\b[^>]*>/i.exec(svg)?.[0] ?? '';

      expect(/\swidth="([^"]*)"/.exec(tag)?.[1], `${picture.key}: width`).toBe(String(width));
      expect(/\sheight="([^"]*)"/.exec(tag)?.[1], `${picture.key}: height`).toBe(String(height));
      expect(/\sviewBox="([^"]*)"/.exec(tag)?.[1], `${picture.key}: frame`).toBe(`0 0 ${width} ${height}`);
      expect(svg, `${picture.key}: shapes`).toMatch(/<(path|rect|circle|ellipse|polygon)\b/);
      expect(svg, `${picture.key}: no script, style, embedded image, link or event handler`).not.toMatch(
        /<(script|style|image|foreignObject)\b|href\s*=|@import|data:|\son\w+\s*=/i,
      );
      expect(svg.replace(/\sxmlns(:\w+)?\s*=\s*"[^"]*"/g, ''), `${picture.key}: no external URL`).not.toMatch(/https?:|\/\//i);
    }
    const drawings = [...NEW_PICTURES.map(({ picture }) => picture), ...OLD_PICTURES].map(svgText);
    expect(new Set(drawings).size, 'different drawings').toBe(drawings.length);
  });
});

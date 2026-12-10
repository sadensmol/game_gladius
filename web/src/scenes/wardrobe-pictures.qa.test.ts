import { describe, expect, it } from 'vitest';

import {
  BOY_GI,
  BOY_GI_MOVING_FRONT,
  BOY_GI_MOVING_SIDE,
  BOY_GI_SITTING,
  GIRL_GI,
  GIRL_GI_MOVING_FRONT,
  GIRL_GI_MOVING_SIDE,
  GIRL_GI_SITTING,
  WARDROBE,
  WARDROBE_OPEN,
} from '../assets';

type Picture = { readonly key: string; readonly url: string };

const WARDROBES: readonly Picture[] = [WARDROBE, WARDROBE_OPEN];
const WORN_KIMONOS: readonly Picture[] = [
  GIRL_GI_SITTING,
  GIRL_GI_MOVING_FRONT,
  GIRL_GI_MOVING_SIDE,
  BOY_GI_SITTING,
  BOY_GI_MOVING_FRONT,
  BOY_GI_MOVING_SIDE,
];
// a grey has almost the same red, green and blue
const GREY_SPREAD_MAX = 16;
// a tint darkens a color, so a kimono needs a light one to show it
const LIGHT_MIN = 0xe0;

const IMAGE_SVG_URLS: Record<string, string> = import.meta.glob('../assets/images/*.svg', { query: '?url', import: 'default', eager: true });
const IMAGE_SVG_TEXTS: Record<string, string> = import.meta.glob('../assets/images/*.svg', { query: '?raw', import: 'default', eager: true });

function svgText({ key, url }: Picture): string {
  const path = Object.keys(IMAGE_SVG_URLS).find((p) => IMAGE_SVG_URLS[p] === url);
  expect(path, `${key}: one of the game's own SVG pictures`).toBeDefined();
  return path === undefined ? '' : (IMAGE_SVG_TEXTS[path] ?? '');
}

function expectDrawing(picture: Picture, width: number, height: number): void {
  const svg = svgText(picture);
  const tag = /<svg\b[^>]*>/i.exec(svg)?.[0] ?? '';
  expect(/\swidth="([^"]*)"/.exec(tag)?.[1], `${picture.key}: width`).toBe(String(width));
  expect(/\sheight="([^"]*)"/.exec(tag)?.[1], `${picture.key}: height`).toBe(String(height));
  expect(/\sviewBox="([^"]*)"/.exec(tag)?.[1], `${picture.key}: frame`).toBe(`0 0 ${width} ${height}`);
  expect(svg, `${picture.key}: shapes`).toMatch(/<(path|rect|circle|ellipse|polygon)\b/);
  expect(svg, `${picture.key}: no script, style, text, embedded image, link or event handler`).not.toMatch(
    /<(script|style|text|image|foreignObject)\b|href\s*=|@import|data:|\son\w+\s*=/i,
  );
  expect(svg.replace(/\sxmlns(:\w+)?\s*=\s*"[^"]*"/g, ''), `${picture.key}: no external URL`).not.toMatch(/https?:|\/\//i);
}

// the red, green and blue of each color of a drawing
function colors(picture: Picture): readonly (readonly number[])[] {
  const painted = Array.from(svgText(picture).matchAll(/\b(?:fill|stroke|stop-color)\s*[=:]\s*["']?\s*([^"';\s]+)/gi), (m) => (m[1] ?? '').toLowerCase()).filter(
    (color) => color !== 'none',
  );
  expect(
    painted.filter((color) => !/^#[0-9a-f]{6}$/.test(color)),
    `${picture.key}: colors that are no hex number of six digits`,
  ).toEqual([]);
  return painted.map((color) => [1, 3, 5].map((at) => Number.parseInt(color.slice(at, at + 2), 16)));
}

function expectDifferent(pictures: readonly Picture[]): void {
  expect(new Set(pictures.map(svgText)).size, 'different drawings').toBe(pictures.length);
}

describe('the pictures of the wardrobe', () => {
  it('are two different self-contained drawings in the size of the wardrobe (AC1)', () => {
    for (const picture of WARDROBES) {
      expectDrawing(picture, 150, 400);
    }
    expectDifferent(WARDROBES);
  });
});

describe('the pictures of the worn kimono', () => {
  it('are different self-contained drawings in the frame of a person, in light greys that take the color of the kimono (AC5)', () => {
    for (const picture of WORN_KIMONOS) {
      expectDrawing(picture, 400, 400);
      const tones = colors(picture);
      expect(
        tones.filter((tone) => Math.max(...tone) - Math.min(...tone) > GREY_SPREAD_MAX),
        `${picture.key}: colors that are no grey`,
      ).toEqual([]);
      expect(Math.max(...tones.map((tone) => Math.min(...tone))), `${picture.key}: the lightest color`).toBeGreaterThanOrEqual(LIGHT_MIN);
    }
    expectDifferent([...WORN_KIMONOS, GIRL_GI, BOY_GI]);
  });
});

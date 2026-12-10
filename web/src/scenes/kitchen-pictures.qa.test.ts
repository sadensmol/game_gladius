import { describe, expect, it } from 'vitest';

import { HALL_WALLPAPER, KITCHEN_FLOOR, KITCHEN_FURNITURE, KITCHEN_WALLPAPER, ROOM_FLOOR, ROOM_WALLPAPER, ROOM_WALLPAPER_BLUE, SOFA } from '../assets';

const COLOURED_SATURATION_MIN = 0.3;
const LIGHT_MIN = 0.65;
const WHITE_LIGHTNESS_MIN = 0.95;
// a grey has no hue worth a check
const GREY_SATURATION_MAX = 0.1;

type Picture = { readonly key: string; readonly url: string };
type Hsl = { readonly hue: number; readonly saturation: number; readonly lightness: number };

const KITCHEN_PICTURES: readonly { readonly picture: Picture; readonly width: string; readonly height: string }[] = [
  { picture: KITCHEN_WALLPAPER, width: '800', height: '420' },
  { picture: KITCHEN_FLOOR, width: '800', height: '180' },
  { picture: KITCHEN_FURNITURE, width: '460', height: '310' },
];

const IMAGE_SVG_URLS: Record<string, string> = import.meta.glob('../assets/images/*.svg', { query: '?url', import: 'default', eager: true });
const IMAGE_SVG_TEXTS: Record<string, string> = import.meta.glob('../assets/images/*.svg', { query: '?raw', import: 'default', eager: true });

function svgText({ key, url }: Picture): string {
  const path = Object.keys(IMAGE_SVG_URLS).find((p) => IMAGE_SVG_URLS[p] === url);
  expect(path, `${key}: one of the game's own SVG pictures`).toBeDefined();
  return path === undefined ? '' : (IMAGE_SVG_TEXTS[path] ?? '');
}

function hsl(hex: string): Hsl {
  const digits = hex.length === 3 ? Array.from(hex, (d) => `${d}${d}`).join('') : hex;
  const [r, g, b] = [0, 2, 4].map((i) => Number.parseInt(digits.slice(i, i + 2), 16) / 255) as [number, number, number];
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  if (max === min) {
    return { hue: 0, saturation: 0, lightness };
  }
  const chroma = max - min;
  const saturation = chroma / (1 - Math.abs(2 * lightness - 1));
  let hue: number;
  if (max === r) {
    hue = 60 * (((g - b) / chroma + 6) % 6);
  } else if (max === g) {
    hue = 60 * ((b - r) / chroma + 2);
  } else {
    hue = 60 * ((r - g) / chroma + 4);
  }
  return { hue, saturation, lightness };
}

// each colour of a drawing once; every colour is a hex number, so none escapes the check
function colours(picture: Picture): readonly Hsl[] {
  const painted = Array.from(svgText(picture).matchAll(/\b(?:fill|stroke|stop-color)\s*[=:]\s*["']?\s*([^"';\s]+)/gi), (m) => (m[1] ?? '').toLowerCase()).filter(
    (colour) => colour !== 'none',
  );
  expect(
    painted.filter((colour) => !/^#([0-9a-f]{6}|[0-9a-f]{3})$/.test(colour)),
    `${picture.key}: colours that are no hex number`,
  ).toEqual([]);
  expect(painted.length, `${picture.key}: colours`).toBeGreaterThan(0);
  return Array.from(new Set(painted), (colour) => hsl(colour.slice(1)));
}

describe('the pictures of the kitchen', () => {
  it('are self-contained drawings in their sizes, each one different (TECH-120 AC9)', () => {
    for (const { picture, width, height } of KITCHEN_PICTURES) {
      const svg = svgText(picture);
      const tag = /<svg\b[^>]*>/i.exec(svg)?.[0] ?? '';

      expect(/\swidth="([^"]*)"/.exec(tag)?.[1], `${picture.key}: width`).toBe(width);
      expect(/\sheight="([^"]*)"/.exec(tag)?.[1], `${picture.key}: height`).toBe(height);
      expect(svg, `${picture.key}: no script, style, embedded image, link or event handler`).not.toMatch(
        /<(script|style|image|foreignObject)\b|href\s*=|@import|data:|\son\w+\s*=/i,
      );
      expect(svg.replace(/\sxmlns(:\w+)?\s*=\s*"[^"]*"/g, ''), `${picture.key}: no external URL`).not.toMatch(/https?:|\/\//i);
    }
    const drawings = [...KITCHEN_PICTURES.map(({ picture }) => picture), ROOM_WALLPAPER, ROOM_WALLPAPER_BLUE, HALL_WALLPAPER, ROOM_FLOOR, SOFA].map(svgText);
    expect(new Set(drawings).size, 'different drawings').toBe(drawings.length);
  });

  it('paint the walls in light yellow only and the tiles in grey-blue tones, nothing in white (TECH-120 AC9)', () => {
    const walls = colours(KITCHEN_WALLPAPER);
    const tiles = colours(KITCHEN_FLOOR);

    expect(
      walls.filter(({ hue, saturation }) => hue < 35 || hue > 60 || saturation < COLOURED_SATURATION_MIN),
      'colours of the walls that are not yellow',
    ).toEqual([]);
    expect(Math.max(...walls.map(({ lightness }) => lightness)), 'the lightest colour of the walls').toBeGreaterThanOrEqual(LIGHT_MIN);
    expect(tiles.length, 'tones of the tiles').toBeGreaterThanOrEqual(2);
    expect(
      tiles.filter(({ hue, saturation }) => saturation > GREY_SATURATION_MAX && (hue < 180 || hue > 250)),
      'colours of the tiles that are not grey or blue',
    ).toEqual([]);
    expect(
      [...walls, ...tiles].filter(({ lightness }) => lightness >= WHITE_LIGHTNESS_MIN),
      'white on the walls or the floor',
    ).toEqual([]);
  });
});

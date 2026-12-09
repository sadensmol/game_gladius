import { describe, expect, it } from 'vitest';

import {
  BED,
  BEDSIDE_TABLE,
  BELT_GREY_WHITE,
  BELT_WHITE,
  BOY,
  FIGHTER,
  FIGHTER_BACK_ARM_UP,
  FIGHTER_FRONT_ARM_UP,
  GIRL,
  KIMONO,
  LOGO,
  PET_CAT,
  PET_DOG,
  PET_RABBIT,
  ROOM_FLOOR,
  ROOM_WALLPAPER,
} from './assets';

const PINK_HUE_FROM = 300;
const PINK_HUE_TO = 10;
const PINK_SATURATION_MIN = 0.3;
const PINK_LIGHTNESS_MIN = 0.6;
const WOOD_HUE_MIN = 15;
const WOOD_HUE_MAX = 45;
const WOOD_LIGHTNESS_MIN = 0.15;
const WOOD_LIGHTNESS_MAX = 0.65;

type ImageAsset = { readonly key: string; readonly url: string };
type Hsl = { readonly hue: number; readonly saturation: number; readonly lightness: number };

const ROOM_ASSETS: readonly (readonly [string, ImageAsset])[] = [
  ['ROOM_WALLPAPER', ROOM_WALLPAPER],
  ['ROOM_FLOOR', ROOM_FLOOR],
  ['BEDSIDE_TABLE', BEDSIDE_TABLE],
  ['BED', BED],
];

const OTHER_ASSETS: readonly ImageAsset[] = [
  LOGO,
  FIGHTER,
  FIGHTER_FRONT_ARM_UP,
  FIGHTER_BACK_ARM_UP,
  GIRL,
  BOY,
  PET_CAT,
  PET_DOG,
  PET_RABBIT,
  BELT_WHITE,
  BELT_GREY_WHITE,
  KIMONO,
];

const IMAGE_SVG_URLS: Record<string, string> = import.meta.glob('./assets/images/*.svg', { query: '?url', import: 'default', eager: true });
const IMAGE_SVG_TEXTS: Record<string, string> = import.meta.glob('./assets/images/*.svg', { query: '?raw', import: 'default', eager: true });

function imageSvgText(asset: ImageAsset, name: string): string {
  const path = Object.keys(IMAGE_SVG_URLS).find((p) => IMAGE_SVG_URLS[p] === asset.url);
  expect(path, `${name}.url is the URL of an SVG in the game images`).toBeDefined();
  const svg = path === undefined ? undefined : IMAGE_SVG_TEXTS[path];
  expect(svg, `${name} SVG text`).toBeDefined();
  return svg ?? '';
}

function expectSelfContained(svg: string, name: string): void {
  const withoutNamespaces = svg.replace(/\sxmlns(:\w+)?\s*=\s*"[^"]*"/g, '');

  expect(svg, `${name}: no script`).not.toMatch(/<script/i);
  expect(svg, `${name}: no embedded image`).not.toMatch(/<image/i);
  expect(svg, `${name}: no foreignObject`).not.toMatch(/<foreignObject/i);
  expect(svg, `${name}: no link`).not.toMatch(/href\s*=/i);
  expect(svg, `${name}: no style import`).not.toMatch(/@import/i);
  expect(svg, `${name}: no data URL`).not.toMatch(/data:/i);
  expect(svg, `${name}: no event handler`).not.toMatch(/\son\w+\s*=/i);
  expect(withoutNamespaces, `${name}: no external URL`).not.toMatch(/https?:|\/\//i);
}

function svgTagAttribute(svg: string, attribute: string): string | undefined {
  const tag = /<svg\b[^>]*>/i.exec(svg)?.[0] ?? '';
  return new RegExp(`\\s${attribute}\\s*=\\s*"([^"]*)"`).exec(tag)?.[1];
}

function fillColours(svg: string): string[] {
  return Array.from(svg.matchAll(/fill\s*[=:]\s*["']?\s*#([0-9a-f]{6}|[0-9a-f]{3})\b/gi), (m) => (m[1] ?? '').toLowerCase());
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

function isPink(hex: string): boolean {
  const { hue, saturation, lightness } = hsl(hex);
  return (hue >= PINK_HUE_FROM || hue <= PINK_HUE_TO) && saturation >= PINK_SATURATION_MIN && lightness >= PINK_LIGHTNESS_MIN;
}

function isWood(hex: string): boolean {
  const { hue, saturation, lightness } = hsl(hex);
  return saturation > 0 && hue >= WOOD_HUE_MIN && hue <= WOOD_HUE_MAX && lightness >= WOOD_LIGHTNESS_MIN && lightness <= WOOD_LIGHTNESS_MAX;
}

describe('room pictures', () => {
  it('draw the wallpaper, the floor, the bedside table and the bed as four own self-contained sized SVGs (AC6)', () => {
    const keys = ROOM_ASSETS.map(([, asset]) => asset.key);
    const texts: string[] = [];
    for (const [name, asset] of ROOM_ASSETS) {
      expect(asset.key, `${name} has a shared name`).not.toBe('');
      expect(
        OTHER_ASSETS.some((other) => other.key === asset.key),
        `${name} has a shared name no other picture uses`,
      ).toBe(false);
      const svg = imageSvgText(asset, name);
      expect(svg.trimStart(), `${name} is an SVG`).toMatch(/^(<\?xml[^>]*\?>\s*)?<svg[\s>]/);
      expect(svg, `${name} is a whole SVG`).toMatch(/<\/svg>\s*$/);
      expectSelfContained(svg, name);
      for (const attribute of ['width', 'height', 'viewBox']) {
        expect(svgTagAttribute(svg, attribute), `${name} has a ${attribute}`).toBeDefined();
      }
      texts.push(svg);
    }
    expect(new Set(keys).size, 'four different shared names').toBe(ROOM_ASSETS.length);
    expect(new Set(texts).size, 'each picture is its own drawing').toBe(ROOM_ASSETS.length);
  });

  it('paint the wallpaper only in pink tones (AC1)', () => {
    const fills = fillColours(imageSvgText(ROOM_WALLPAPER, 'ROOM_WALLPAPER'));

    expect(fills.length, 'wallpaper fills').toBeGreaterThan(0);
    expect(
      fills.filter((fill) => !isPink(fill)),
      'wallpaper fills that are not pink',
    ).toEqual([]);
  });

  it('paint the floor only in brown wood tones (AC2)', () => {
    const fills = fillColours(imageSvgText(ROOM_FLOOR, 'ROOM_FLOOR'));

    expect(fills.length, 'floor fills').toBeGreaterThan(0);
    expect(
      fills.filter((fill) => !isWood(fill)),
      'floor fills that are not wood',
    ).toEqual([]);
  });

  it('draw a wooden bedside table with no pink, so it stands out from the wallpaper (AC3)', () => {
    const fills = fillColours(imageSvgText(BEDSIDE_TABLE, 'BEDSIDE_TABLE'));

    expect(fills.some(isWood), 'the bedside table has a wood fill').toBe(true);
    expect(fills.filter(isPink), 'pink fills of the bedside table').toEqual([]);
  });

  it('draw a bed with no pink, so it stands out from the wallpaper (AC4)', () => {
    const fills = fillColours(imageSvgText(BED, 'BED'));

    expect(fills.length, 'bed fills').toBeGreaterThan(0);
    expect(fills.filter(isPink), 'pink fills of the bed').toEqual([]);
  });
});

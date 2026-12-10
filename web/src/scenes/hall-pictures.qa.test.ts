import { describe, expect, it } from 'vitest';

import { DOOR, DOOR_OPEN, HALL_WALLPAPER, PET_CAT, PET_CAT_SITTING, PET_DOG, PET_DOG_SITTING, ROOM_WALLPAPER_BLUE, SOFA } from '../assets';

const COLOURED_SATURATION_MIN = 0.3;
const DARK_LIGHTNESS_MAX = 0.25;

type Picture = { readonly key: string; readonly url: string };
type Hsl = { readonly hue: number; readonly saturation: number; readonly lightness: number };

const NEW_PICTURES: readonly { readonly picture: Picture; readonly width: string; readonly height: string }[] = [
  { picture: DOOR, width: '150', height: '330' },
  { picture: DOOR_OPEN, width: '150', height: '330' },
  { picture: HALL_WALLPAPER, width: '800', height: '420' },
  { picture: SOFA, width: '440', height: '230' },
  { picture: PET_CAT_SITTING, width: '200', height: '200' },
  { picture: PET_DOG_SITTING, width: '200', height: '200' },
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

// each colour of a drawing once
function colours(picture: Picture): readonly Hsl[] {
  const found = svgText(picture).matchAll(/\b(?:fill|stroke|stop-color)\s*[=:]\s*["']?\s*#([0-9a-f]{6}|[0-9a-f]{3})\b/gi);
  const tones = Array.from(new Set(Array.from(found, (m) => (m[1] ?? '').toLowerCase())), hsl);
  expect(tones.length, `${picture.key}: colours`).toBeGreaterThan(0);
  return tones;
}

function hasHue({ hue, saturation }: Hsl, from: number, to: number): boolean {
  return hue >= from && hue <= to && saturation >= COLOURED_SATURATION_MIN;
}

function isPink({ hue, saturation, lightness }: Hsl): boolean {
  return (hue >= 300 || hue <= 10) && saturation >= COLOURED_SATURATION_MIN && lightness >= 0.6;
}

function meanLightness(tones: readonly Hsl[]): number {
  return tones.reduce((sum, { lightness }) => sum + lightness, 0) / tones.length;
}

describe('the pictures of the door and the hall', () => {
  it('are self-contained drawings in their sizes, each one different (AC9)', () => {
    for (const { picture, width, height } of NEW_PICTURES) {
      const svg = svgText(picture);
      const tag = /<svg\b[^>]*>/i.exec(svg)?.[0] ?? '';

      expect(/\swidth="([^"]*)"/.exec(tag)?.[1], `${picture.key}: width`).toBe(width);
      expect(/\sheight="([^"]*)"/.exec(tag)?.[1], `${picture.key}: height`).toBe(height);
      expect(svg, `${picture.key}: no script, style, embedded image, link or event handler`).not.toMatch(
        /<(script|style|image|foreignObject)\b|href\s*=|@import|data:|\son\w+\s*=/i,
      );
      expect(svg.replace(/\sxmlns(:\w+)?\s*=\s*"[^"]*"/g, ''), `${picture.key}: no external URL`).not.toMatch(/https?:|\/\//i);
    }
    const drawings = [...NEW_PICTURES.map(({ picture }) => picture), PET_CAT, PET_DOG].map(svgText);
    expect(new Set(drawings).size, 'different drawings').toBe(drawings.length);
  });

  it('paint the hall in blue only, stronger than the room of a boy, and the sofa in a darker blue (AC9)', () => {
    const walls = colours(HALL_WALLPAPER);
    const sofaBlues = colours(SOFA).filter((tone) => hasHue(tone, 200, 250));

    expect(
      walls.filter((tone) => !hasHue(tone, 200, 225)),
      'colours of the walls that are not blue',
    ).toEqual([]);
    expect(meanLightness(walls), 'lightness of the walls against the room of a boy').toBeLessThan(meanLightness(colours(ROOM_WALLPAPER_BLUE)));
    expect(sofaBlues, 'blues of the sofa').not.toEqual([]);
    expect(meanLightness(sofaBlues), 'lightness of the sofa against the walls').toBeLessThan(meanLightness(walls));
  });

  it('draw wooden doors with no pink, and a dark doorway behind the open one (AC9)', () => {
    for (const picture of [DOOR, DOOR_OPEN]) {
      const tones = colours(picture);

      expect(
        tones.filter((tone) => hasHue(tone, 15, 45)),
        `${picture.key}: wood`,
      ).not.toEqual([]);
      expect(tones.filter(isPink), `${picture.key}: pink`).toEqual([]);
    }
    expect(
      colours(DOOR_OPEN).filter(({ lightness }) => lightness <= DARK_LIGHTNESS_MAX),
      'dark colours of the doorway',
    ).not.toEqual([]);
  });
});

import { describe, expect, it, vi } from 'vitest';

import { BED } from '../assets';
import type { Character, Gender } from '../character';
import { nativeHud } from '../qa/school98/native-hud';
import { TrainingScene } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const CHARACTER_KEY = 'character';
const WALLPAPER_INDEX = 0;
const BED_INDEX = 3;
const CHILD_AGE = 10;
const ADULT_AGE = 30;
const COLOURED_SATURATION_MIN = 0.3;

type Hsl = { readonly hue: number; readonly saturation: number; readonly lightness: number };

const IMAGE_SVG_URLS: Record<string, string> = import.meta.glob('../assets/images/*.svg', { query: '?url', import: 'default', eager: true });
const IMAGE_SVG_TEXTS: Record<string, string> = import.meta.glob('../assets/images/*.svg', { query: '?raw', import: 'default', eager: true });

// any method this test does not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

function shownSvgUrls(character: Character): string[] {
  const urls = new Map<string, string>();
  const keys: string[] = [];
  const scene = new TrainingScene();
  Object.assign(scene, {
    scale: withFallback({ width: 1280, height: 720 }),
    events: withFallback({}),
    add: withFallback({
      image: (_x: number, _y: number, key: string) => {
        keys.push(key);
        return withFallback({});
      },
    }),
    load: withFallback({ svg: (key: string, url: string) => urls.set(key, url) }),
    registry: { get: (key: string) => (key === CHARACTER_KEY ? character : undefined), has: (key: string) => key === CHARACTER_KEY },
  });
  Object.assign(scene, { scene: nativeHud(scene).plugin });
  scene.preload();
  scene.create();
  return keys.map((key) => urls.get(key) ?? '');
}

function pictureUrl(gender: Gender, age: number, index: number): string {
  return shownSvgUrls({ gender, name: 'Nika', age, belt: 'white', floor: 1, kimono: 'white', pet: 'none' })[index] ?? '';
}

function svgText(url: string, name: string): string {
  const path = Object.keys(IMAGE_SVG_URLS).find((p) => IMAGE_SVG_URLS[p] === url);
  expect(path, `${name}: one of the game's own SVG pictures`).toBeDefined();
  return path === undefined ? '' : (IMAGE_SVG_TEXTS[path] ?? '');
}

function expectSelfContainedSvg(svg: string, name: string, width: string, height: string): void {
  const tag = /<svg\b[^>]*>/i.exec(svg)?.[0] ?? '';
  expect(/\swidth="([^"]*)"/.exec(tag)?.[1], `${name}: width`).toBe(width);
  expect(/\sheight="([^"]*)"/.exec(tag)?.[1], `${name}: height`).toBe(height);
  expect(svg, `${name}: no script, style, embedded image, link or event handler`).not.toMatch(
    /<(script|style|image|foreignObject)\b|href\s*=|@import|data:|\son\w+\s*=/i,
  );
  expect(svg.replace(/\sxmlns(:\w+)?\s*=\s*"[^"]*"/g, ''), `${name}: no external URL`).not.toMatch(/https?:|\/\//i);
}

function colours(svg: string): string[] {
  return Array.from(svg.matchAll(/\b(?:fill|stroke|stop-color)\s*[=:]\s*["']?\s*#([0-9a-f]{6}|[0-9a-f]{3})\b/gi), (m) =>
    (m[1] ?? '').toLowerCase(),
  );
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

function hasHue(hex: string, from: number, to: number): boolean {
  const { hue, saturation } = hsl(hex);
  return hue >= from && hue <= to && saturation >= COLOURED_SATURATION_MIN;
}

function isPink(hex: string): boolean {
  const { hue, saturation, lightness } = hsl(hex);
  return (hue >= 300 || hue <= 10) && saturation >= 0.3 && lightness >= 0.6;
}

describe('the pictures of the training room of the player', () => {
  it('paint the walls of a boy only in light-blue tones (AC1)', () => {
    const svg = svgText(pictureUrl('boy', CHILD_AGE, WALLPAPER_INDEX), 'walls of a boy');
    const tones = colours(svg);

    expect(tones.length, 'colours of the walls').toBeGreaterThan(0);
    expect(
      tones.filter((tone) => !hasHue(tone, 190, 220) || hsl(tone).lightness < 0.7),
      'colours that are not light blue',
    ).toEqual([]);
    expectSelfContainedSvg(svg, 'walls of a boy', '800', '420');
  });

  it('draw the bed of a boy with blue bedding, as an own picture (AC3)', () => {
    const url = pictureUrl('boy', CHILD_AGE, BED_INDEX);

    expect(url, 'bed of a boy against the bed of an adult').not.toBe(BED.url);
    expect(
      colours(svgText(url, 'bed of a boy')).some((tone) => hasHue(tone, 190, 250)),
      'blue in the bed of a boy',
    ).toBe(true);
  });

  it('draw the bed of a girl with lilac bedding (AC4)', () => {
    const tones = colours(svgText(pictureUrl('girl', CHILD_AGE, BED_INDEX), 'bed of a girl'));

    expect(
      tones.some((tone) => hasHue(tone, 255, 295)),
      'lilac in the bed of a girl',
    ).toBe(true);
  });

  it('draw three different self-contained beds with no pink (AC6)', () => {
    const beds = [
      ['bed of a boy', pictureUrl('boy', CHILD_AGE, BED_INDEX)],
      ['bed of a girl', pictureUrl('girl', CHILD_AGE, BED_INDEX)],
      ['bed of an adult', pictureUrl('boy', ADULT_AGE, BED_INDEX)],
    ] as const;

    expect(new Set(beds.map(([name, url]) => svgText(url, name))).size, 'different drawings').toBe(beds.length);
    for (const [name, url] of beds) {
      const svg = svgText(url, name);
      expect(colours(svg).length, `${name}: colours`).toBeGreaterThan(0);
      expect(colours(svg).filter(isPink), `${name}: pink colours`).toEqual([]);
      expectSelfContainedSvg(svg, name, '360', '180');
    }
  });
});

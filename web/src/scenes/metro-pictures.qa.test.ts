import { describe, expect, it } from 'vitest';

import {
  HOUSE_DOOR,
  HOUSE_DOOR_OPEN,
  METRO_ENTRANCE,
  METRO_FLOOR,
  METRO_STAIRS,
  METRO_WALLPAPER,
  PASSAGE_ARCH,
  STREET_FLOOR,
  STREET_WALLPAPER,
  TRAIN,
  TRAIN_DOORS,
  TRAIN_DOORS_OPEN,
  TRAIN_FLOOR,
  TRAIN_WALLPAPER,
} from '../assets';

type Picture = { readonly key: string; readonly url: string };

const WALL = ['800', '420'];
const FLOOR = ['800', '180'];
const DOOR = ['150', '330'];

const SIZES: readonly { readonly picture: Picture; readonly size: readonly string[] }[] = [
  { picture: STREET_WALLPAPER, size: WALL },
  { picture: METRO_WALLPAPER, size: WALL },
  { picture: TRAIN_WALLPAPER, size: WALL },
  { picture: STREET_FLOOR, size: FLOOR },
  { picture: METRO_FLOOR, size: FLOOR },
  { picture: TRAIN_FLOOR, size: FLOOR },
  { picture: HOUSE_DOOR, size: DOOR },
  { picture: HOUSE_DOOR_OPEN, size: DOOR },
  { picture: METRO_ENTRANCE, size: DOOR },
  { picture: METRO_STAIRS, size: DOOR },
  { picture: PASSAGE_ARCH, size: DOOR },
];
const PICTURES: readonly Picture[] = [...SIZES.map(({ picture }) => picture), TRAIN, TRAIN_DOORS, TRAIN_DOORS_OPEN];

const IMAGE_SVG_URLS: Record<string, string> = import.meta.glob('../assets/images/*.svg', { query: '?url', import: 'default', eager: true });
const IMAGE_SVG_TEXTS: Record<string, string> = import.meta.glob('../assets/images/*.svg', { query: '?raw', import: 'default', eager: true });

function svgText({ key, url }: Picture): string {
  const path = Object.keys(IMAGE_SVG_URLS).find((p) => IMAGE_SVG_URLS[p] === url);
  expect(path, `${key}: one of the game's own SVG pictures`).toBeDefined();
  return path === undefined ? '' : (IMAGE_SVG_TEXTS[path] ?? '');
}

describe('the pictures of the street, the metro and the trains', () => {
  it('are self-contained drawings with no word, each one different and in its size (TECH-126 AC12)', () => {
    for (const { picture, size } of SIZES) {
      const tag = /<svg\b[^>]*>/i.exec(svgText(picture))?.[0] ?? '';

      expect([/\swidth="([^"]*)"/.exec(tag)?.[1], /\sheight="([^"]*)"/.exec(tag)?.[1]], `${picture.key}: size`).toEqual(size);
    }
    for (const picture of PICTURES) {
      // the sign of the metro
      const svg = svgText(picture).replace(/<text\b[^>]*>\s*M\s*<\/text>/g, '');

      expect(svg, `${picture.key}: no script, style, text, embedded image, link or event handler`).not.toMatch(
        /<(script|style|text|image|foreignObject)\b|href\s*=|@import|data:|\son\w+\s*=/i,
      );
      expect(svg.replace(/\sxmlns(:\w+)?\s*=\s*"[^"]*"/g, ''), `${picture.key}: no external URL`).not.toMatch(/https?:|\/\//i);
    }
    const drawings = PICTURES.map(svgText);
    expect(new Set(drawings).size, 'different drawings').toBe(drawings.length);
  });
});

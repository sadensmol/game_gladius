import { describe, expect, it } from 'vitest';

import {
  DISH_APPLE_PIE,
  DISH_BURGER,
  DISH_COLA,
  DISH_FRIES,
  DISH_ICE_CREAM,
  DISH_NUGGETS,
  MCDONALDS,
  MCDONALDS_COUNTER,
  MCDONALDS_DOOR,
  MCDONALDS_DOOR_OPEN,
  MCDONALDS_FLOOR,
  MCDONALDS_OPEN,
  MCDONALDS_TABLE,
  MCDONALDS_WALLPAPER,
} from '../assets';

type Picture = { readonly key: string; readonly url: string };
type Sized = { readonly picture: Picture; readonly size: readonly [width: string, height: string] };

const DISHES: readonly Sized[] = [DISH_BURGER, DISH_FRIES, DISH_NUGGETS, DISH_COLA, DISH_ICE_CREAM, DISH_APPLE_PIE].map((picture) => ({
  picture,
  size: ['90', '90'],
}));
const ROOM: readonly Sized[] = [
  { picture: MCDONALDS_OPEN, size: ['400', '280'] },
  { picture: MCDONALDS_WALLPAPER, size: ['800', '420'] },
  { picture: MCDONALDS_FLOOR, size: ['800', '180'] },
  { picture: MCDONALDS_DOOR, size: ['150', '330'] },
  { picture: MCDONALDS_DOOR_OPEN, size: ['150', '330'] },
  { picture: MCDONALDS_COUNTER, size: ['350', '310'] },
  { picture: MCDONALDS_TABLE, size: ['205', '170'] },
];

const IMAGE_SVG_URLS: Record<string, string> = import.meta.glob('../assets/images/*.svg', { query: '?url', import: 'default', eager: true });
const IMAGE_SVG_TEXTS: Record<string, string> = import.meta.glob('../assets/images/*.svg', { query: '?raw', import: 'default', eager: true });

function svgText({ key, url }: Picture): string {
  const path = Object.keys(IMAGE_SVG_URLS).find((p) => IMAGE_SVG_URLS[p] === url);
  expect(path, `${key}: one of the game's own SVG pictures`).toBeDefined();
  return path === undefined ? '' : (IMAGE_SVG_TEXTS[path] ?? '');
}

function expectOwnDrawings(pictures: readonly Sized[]): void {
  for (const { picture, size } of pictures) {
    const svg = svgText(picture);
    const tag = /<svg\b[^>]*>/i.exec(svg)?.[0] ?? '';
    expect([/\swidth="([^"]*)"/.exec(tag)?.[1], /\sheight="([^"]*)"/.exec(tag)?.[1]], `${picture.key}: size`).toEqual(size);
    expect(svg, `${picture.key}: no script, style, text, embedded image, link or event handler`).not.toMatch(
      /<(script|style|text|image|foreignObject)\b|href\s*=|@import|data:|\son\w+\s*=/i,
    );
    expect(svg.replace(/\sxmlns(:\w+)?\s*=\s*"[^"]*"/g, ''), `${picture.key}: no external URL`).not.toMatch(/https?:|\/\//i);
  }
  // the open doors are not a copy of the closed ones
  const drawings = [...pictures.map(({ picture }) => picture), MCDONALDS].map(svgText);
  expect(new Set(drawings).size, 'different drawings').toBe(drawings.length);
}

describe("the pictures of McDonald's", () => {
  it('show the open doors and the room in self-contained drawings with no word (TECH-132 AC2)', () => {
    expectOwnDrawings(ROOM);
  });

  it('show six different dishes in self-contained drawings with no word (TECH-132 AC3)', () => {
    expectOwnDrawings(DISHES);
  });
});

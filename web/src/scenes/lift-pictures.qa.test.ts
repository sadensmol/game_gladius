import { describe, expect, it } from 'vitest';

import {
  CORRIDOR_WALLPAPER,
  DOOR,
  DOOR_OPEN,
  HALL_WALLPAPER,
  KITCHEN_FLOOR,
  KITCHEN_FURNITURE,
  KITCHEN_WALLPAPER,
  LIFT_DOORS,
  LIFT_DOORS_OPEN,
  LIFT_FLOOR,
  LIFT_LANDING,
  LIFT_WALLPAPER,
  ROOM_FLOOR,
  ROOM_WALLPAPER,
  ROOM_WALLPAPER_BLUE,
  TOILET_DOOR,
  TOILET_DOOR_OPEN,
  TOILET_FLOOR,
  TOILET_FURNITURE,
  TOILET_WALLPAPER,
} from '../assets';

type Picture = { readonly key: string; readonly url: string };

const SIZED_PICTURES: readonly { readonly picture: Picture; readonly width: string; readonly height: string }[] = [
  { picture: CORRIDOR_WALLPAPER, width: '800', height: '420' },
  { picture: LIFT_WALLPAPER, width: '800', height: '420' },
  { picture: LIFT_FLOOR, width: '800', height: '180' },
  { picture: LIFT_DOORS, width: '150', height: '330' },
  { picture: LIFT_DOORS_OPEN, width: '150', height: '330' },
  { picture: TOILET_DOOR, width: '110', height: '300' },
  { picture: TOILET_DOOR_OPEN, width: '110', height: '300' },
  { picture: TOILET_WALLPAPER, width: '800', height: '420' },
  { picture: TOILET_FLOOR, width: '800', height: '180' },
  { picture: TOILET_FURNITURE, width: '460', height: '310' },
];
const NEW_PICTURES: readonly Picture[] = [...SIZED_PICTURES.map(({ picture }) => picture), LIFT_LANDING];
const OLD_PICTURES: readonly Picture[] = [
  DOOR,
  DOOR_OPEN,
  HALL_WALLPAPER,
  KITCHEN_FLOOR,
  KITCHEN_FURNITURE,
  KITCHEN_WALLPAPER,
  ROOM_FLOOR,
  ROOM_WALLPAPER,
  ROOM_WALLPAPER_BLUE,
];

const IMAGE_SVG_URLS: Record<string, string> = import.meta.glob('../assets/images/*.svg', { query: '?url', import: 'default', eager: true });
const IMAGE_SVG_TEXTS: Record<string, string> = import.meta.glob('../assets/images/*.svg', { query: '?raw', import: 'default', eager: true });

function svgText({ key, url }: Picture): string {
  const path = Object.keys(IMAGE_SVG_URLS).find((p) => IMAGE_SVG_URLS[p] === url);
  expect(path, `${key}: one of the game's own SVG pictures`).toBeDefined();
  return path === undefined ? '' : (IMAGE_SVG_TEXTS[path] ?? '');
}

describe('the pictures of the corridor, the lift and the toilet room', () => {
  it('are self-contained drawings with no text, each one different and in its size (TECH-122 AC12)', () => {
    for (const { picture, width, height } of SIZED_PICTURES) {
      const tag = /<svg\b[^>]*>/i.exec(svgText(picture))?.[0] ?? '';

      expect(/\swidth="([^"]*)"/.exec(tag)?.[1], `${picture.key}: width`).toBe(width);
      expect(/\sheight="([^"]*)"/.exec(tag)?.[1], `${picture.key}: height`).toBe(height);
    }
    for (const picture of NEW_PICTURES) {
      const svg = svgText(picture);

      expect(svg, `${picture.key}: no script, style, text, embedded image, link or event handler`).not.toMatch(
        /<(script|style|text|image|foreignObject)\b|href\s*=|@import|data:|\son\w+\s*=/i,
      );
      expect(svg.replace(/\sxmlns(:\w+)?\s*=\s*"[^"]*"/g, ''), `${picture.key}: no external URL`).not.toMatch(/https?:|\/\//i);
    }
    const drawings = [...NEW_PICTURES, ...OLD_PICTURES].map(svgText);
    expect(new Set(drawings).size, 'different drawings').toBe(drawings.length);
  });
});

import { describe, expect, it } from 'vitest';

import * as assets from './assets';
import {
  AGE_CHEEKS,
  AGE_HEADBAND,
  AGE_LAUGH_LINES,
  AGE_SMILE,
  BOY,
  BOY_BEARD,
  BOY_GI,
  BOY_HAIR,
  BOY_NO_GI,
  BOY_STUBBLE,
  GIRL,
  GIRL_BRAIDS,
  GIRL_BUN,
  GIRL_GI,
  GIRL_HAIR,
  GIRL_NO_GI,
  GIRL_PONYTAIL,
  WORN_BELT_GREY_WHITE,
  WORN_BELT_WHITE,
} from './assets';

type ImageAsset = { readonly key: string; readonly url: string };

const PERSON_VIEW_BOX = '0 0 400 400';

const LAYERS: readonly (readonly [string, ImageAsset])[] = [
  ['GIRL_GI', GIRL_GI],
  ['GIRL_NO_GI', GIRL_NO_GI],
  ['GIRL_HAIR', GIRL_HAIR],
  ['GIRL_BRAIDS', GIRL_BRAIDS],
  ['BOY_GI', BOY_GI],
  ['BOY_NO_GI', BOY_NO_GI],
  ['BOY_HAIR', BOY_HAIR],
  ['BOY_BEARD', BOY_BEARD],
  ['GIRL_PONYTAIL', GIRL_PONYTAIL],
  ['GIRL_BUN', GIRL_BUN],
  ['BOY_STUBBLE', BOY_STUBBLE],
  ['AGE_CHEEKS', AGE_CHEEKS],
  ['AGE_SMILE', AGE_SMILE],
  ['AGE_HEADBAND', AGE_HEADBAND],
  ['AGE_LAUGH_LINES', AGE_LAUGH_LINES],
  ['WORN_BELT_WHITE', WORN_BELT_WHITE],
  ['WORN_BELT_GREY_WHITE', WORN_BELT_GREY_WHITE],
];

const IMAGE_SVG_URLS: Record<string, string> = import.meta.glob('./assets/images/*.svg', { query: '?url', import: 'default', eager: true });
const IMAGE_SVG_TEXTS: Record<string, string> = import.meta.glob('./assets/images/*.svg', { query: '?raw', import: 'default', eager: true });

function isImageAsset(value: unknown): value is ImageAsset {
  return typeof value === 'object' && value !== null && 'key' in value && typeof value.key === 'string' && 'url' in value;
}

function svgText(url: string, name: string): string {
  const path = Object.keys(IMAGE_SVG_URLS).find((p) => IMAGE_SVG_URLS[p] === url);
  expect(path, `${name}.url is the URL of an SVG in the game images`).toBeDefined();
  const svg = path === undefined ? undefined : IMAGE_SVG_TEXTS[path];
  if (svg === undefined) {
    throw new Error(`the ${name} SVG is not in the game images`);
  }
  return svg;
}

function viewBox(svg: string): string | undefined {
  const tag = /<svg\b[^>]*>/i.exec(svg)?.[0] ?? '';
  return /\sviewBox\s*=\s*"([^"]*)"/.exec(tag)?.[1];
}

function expectSelfContained(svg: string, name: string): void {
  const withoutNamespaces = svg.replace(/\sxmlns(:\w+)?\s*=\s*"[^"]*"/g, '');

  expect(svg, `${name} has no script`).not.toMatch(/<script/i);
  expect(svg, `${name} has no embedded image`).not.toMatch(/<image/i);
  expect(svg, `${name} has no foreign object`).not.toMatch(/<foreignObject/i);
  expect(svg, `${name} has no link`).not.toMatch(/href\s*=/i);
  expect(svg, `${name} has no import`).not.toMatch(/@import/i);
  expect(svg, `${name} has no data URL`).not.toMatch(/data:/i);
  expect(svg, `${name} has no event handler`).not.toMatch(/\son\w+\s*=/i);
  expect(withoutNamespaces, `${name} has no outside URL`).not.toMatch(/https?:|\/\//i);
}

describe('character picture layers', () => {
  it('draw each layer as its own self-contained SVG in the 400×400 frame of the body, under a name no other picture uses', () => {
    const allKeys = Object.values(assets)
      .filter(isImageAsset)
      .map((asset) => asset.key);
    const texts: string[] = [];
    for (const [name, layer] of LAYERS) {
      expect(layer.key, `${name} has a name`).not.toBe('');
      expect(
        allKeys.filter((key) => key === layer.key),
        `${name} has a name no other picture uses`,
      ).toHaveLength(1);
      const svg = svgText(layer.url, name);
      expect(svg.trimStart(), `${name} is an SVG`).toMatch(/^(<\?xml[^>]*\?>\s*)?<svg[\s>]/);
      expect(svg, `${name} is not an empty picture`).toMatch(/<(path|rect|circle|ellipse|line|polygon|polyline)\b/);
      expect(svg, `${name} is a whole SVG`).toMatch(/<\/svg>\s*$/);
      expect(viewBox(svg), `${name} is drawn in the frame of the body`).toBe(PERSON_VIEW_BOX);
      expectSelfContained(svg, name);
      texts.push(svg);
    }
    texts.push(svgText(GIRL.url, 'GIRL'), svgText(BOY.url, 'BOY'));

    expect(new Set(texts).size, 'each layer and each body is its own drawing').toBe(LAYERS.length + 2);
  });
});

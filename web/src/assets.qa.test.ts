import { describe, expect, it } from 'vitest';

import { FIGHTER, LOGO } from './assets';

const LOGO_KEY = 'gladius-logo';
const ATTACHMENT_SIZE = 605136;
const ATTACHMENT_SHA256 = 'd9da216f06a578edd8ec0ebbf451c052903ce9211c38a197ecff535baeab4e3b';
const PNG_DATA_URL_PREFIX = 'data:image/png;base64,';
const FIGHTER_KEY = 'bjj-fighter';
const ORANGE_HUE_MIN = 15;
const ORANGE_HUE_MAX = 45;
const ORANGE_SATURATION_MIN = 0.5;
const ORANGE_LIGHTNESS_MIN = 0.3;
const ORANGE_LIGHTNESS_MAX = 0.75;

function isInlineAsset(module: unknown): module is { default: string } {
  return typeof module === 'object' && module !== null && 'default' in module && typeof module.default === 'string';
}

const IMAGE_SVG_URLS: Record<string, string> = import.meta.glob('./assets/images/*.svg', { query: '?url', import: 'default', eager: true });
const IMAGE_SVG_TEXTS: Record<string, string> = import.meta.glob('./assets/images/*.svg', { query: '?raw', import: 'default', eager: true });

function fighterSvgText(): string {
  const path = Object.keys(IMAGE_SVG_URLS).find((p) => IMAGE_SVG_URLS[p] === FIGHTER.url);
  expect(path, 'FIGHTER.url is the URL of an SVG in the game images').toBeDefined();
  const svg = path === undefined ? undefined : IMAGE_SVG_TEXTS[path];
  if (svg === undefined) {
    throw new Error('the fighter SVG is not in the game images');
  }
  return svg;
}

function hexToRgb(hex: string): [number, number, number] {
  const digits = hex.length === 3 ? Array.from(hex, (d) => `${d}${d}`).join('') : hex;
  const channel = (i: number): number => Number.parseInt(digits.slice(i, i + 2), 16) / 255;
  return [channel(0), channel(2), channel(4)];
}

function isOrange(hex: string): boolean {
  const [r, g, b] = hexToRgb(hex);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const lightness = (max + min) / 2;
  if (max === min || max !== r) {
    return false;
  }
  const saturation = (max - min) / (1 - Math.abs(2 * lightness - 1));
  const hue = (60 * (g - b)) / (max - min);
  return (
    hue >= ORANGE_HUE_MIN &&
    hue <= ORANGE_HUE_MAX &&
    saturation >= ORANGE_SATURATION_MIN &&
    lightness >= ORANGE_LIGHTNESS_MIN &&
    lightness <= ORANGE_LIGHTNESS_MAX
  );
}

function fillColours(svg: string): string[] {
  return Array.from(svg.matchAll(/fill\s*[=:]\s*["']?\s*#([0-9a-f]{6}|[0-9a-f]{3})\b/gi), (m) => m[1] ?? '');
}

async function sha256Hex(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

describe('LOGO', () => {
  it('has the shared name gladius-logo', () => {
    expect(LOGO.key).toBe(LOGO_KEY);
  });

  it('points at a PNG in the game assets that is byte for byte the attached logo', async () => {
    expect(LOGO.url).toMatch(/^\/src\/assets\/.+\.png$/);

    const module: unknown = await import(/* @vite-ignore */ `${LOGO.url}?inline`);
    expect(isInlineAsset(module)).toBe(true);
    if (!isInlineAsset(module)) {
      return;
    }
    expect(module.default.startsWith(PNG_DATA_URL_PREFIX)).toBe(true);
    const bytes = Uint8Array.from(atob(module.default.slice(PNG_DATA_URL_PREFIX.length)), (char) => char.charCodeAt(0));

    expect(bytes.length).toBe(ATTACHMENT_SIZE);
    expect(await sha256Hex(bytes)).toBe(ATTACHMENT_SHA256);
  });
});

describe('FIGHTER', () => {
  it('has the shared name bjj-fighter', () => {
    expect(FIGHTER.key).toBe(FIGHTER_KEY);
  });

  it('points at an SVG in the game images with an orange fill', () => {
    const svg = fighterSvgText();

    expect(svg.trimStart()).toMatch(/^(<\?xml[^>]*\?>\s*)?<svg[\s>]/);
    expect(svg).toMatch(/<\/svg>\s*$/);
    expect(fillColours(svg).some(isOrange), 'the SVG has an orange fill').toBe(true);
  });

  it('is self-contained: no script, external link, embedded image, foreign object or data URL', () => {
    const svg = fighterSvgText();
    const withoutNamespaces = svg.replace(/\sxmlns(:\w+)?\s*=\s*"[^"]*"/g, '');

    expect(svg).not.toMatch(/<script/i);
    expect(svg).not.toMatch(/<image/i);
    expect(svg).not.toMatch(/<foreignObject/i);
    expect(svg).not.toMatch(/href\s*=/i);
    expect(svg).not.toMatch(/@import/i);
    expect(svg).not.toMatch(/data:/i);
    expect(svg).not.toMatch(/\son\w+\s*=/i);
    expect(withoutNamespaces).not.toMatch(/https?:|\/\//i);
  });
});

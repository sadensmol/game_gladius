import { describe, expect, it } from 'vitest';

import { FIGHTER, FIGHTER_BACK_ARM_UP, FIGHTER_FRONT_ARM_UP, LOGO, TRAINER_WELCOME } from './assets';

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
const FRONT_ARM_UP_KEY = 'bjj-fighter-front-arm-up';
const BACK_ARM_UP_KEY = 'bjj-fighter-back-arm-up';
const WELCOME_KEY = 'trainer-welcome';
const WAV_DATA_URL_SEPARATOR = ';base64,';
const WAV_PCM_FORMAT = 1;
const WAV_BITS_PER_SAMPLE = 16;
const DURATION_TOLERANCE_MS = 50;
// "Welcome to Gladius! I am your trainer." takes about 2.4 s at a normal speaking rate
const PHRASE_MIN_MS = 1500;
const PHRASE_MAX_MS = 6000;
// a 16-bit recording of speech peaks far above this; a silent or near-silent file stays below it
const SPEECH_PEAK_MIN = 3000;

function isInlineAsset(module: unknown): module is { default: string } {
  return typeof module === 'object' && module !== null && 'default' in module && typeof module.default === 'string';
}

const IMAGE_SVG_URLS: Record<string, string> = import.meta.glob('./assets/images/*.svg', { query: '?url', import: 'default', eager: true });
const IMAGE_SVG_TEXTS: Record<string, string> = import.meta.glob('./assets/images/*.svg', { query: '?raw', import: 'default', eager: true });

function imageSvgText(url: string, name: string): string {
  const path = Object.keys(IMAGE_SVG_URLS).find((p) => IMAGE_SVG_URLS[p] === url);
  expect(path, `${name}.url is the URL of an SVG in the game images`).toBeDefined();
  const svg = path === undefined ? undefined : IMAGE_SVG_TEXTS[path];
  if (svg === undefined) {
    throw new Error(`the ${name} SVG is not in the game images`);
  }
  return svg;
}

function fighterSvgText(): string {
  return imageSvgText(FIGHTER.url, 'FIGHTER');
}

function expectSelfContained(svg: string): void {
  const withoutNamespaces = svg.replace(/\sxmlns(:\w+)?\s*=\s*"[^"]*"/g, '');

  expect(svg).not.toMatch(/<script/i);
  expect(svg).not.toMatch(/<image/i);
  expect(svg).not.toMatch(/<foreignObject/i);
  expect(svg).not.toMatch(/href\s*=/i);
  expect(svg).not.toMatch(/@import/i);
  expect(svg).not.toMatch(/data:/i);
  expect(svg).not.toMatch(/\son\w+\s*=/i);
  expect(withoutNamespaces).not.toMatch(/https?:|\/\//i);
}

function svgSize(svg: string): { width?: string; height?: string; viewBox?: string } {
  const tag = /<svg\b[^>]*>/i.exec(svg)?.[0] ?? '';
  const attribute = (name: string): string | undefined => new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`).exec(tag)?.[1];
  return { width: attribute('width'), height: attribute('height'), viewBox: attribute('viewBox') };
}

type WavInfo = { format: number; channels: number; sampleRate: number; bitsPerSample: number; frames: number; peak: number };

function wavInfo(bytes: Uint8Array): WavInfo {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (offset: number): string => String.fromCharCode(...bytes.subarray(offset, offset + 4));
  expect(tag(0), 'RIFF header').toBe('RIFF');
  expect(tag(8), 'WAVE header').toBe('WAVE');
  let format: Omit<WavInfo, 'frames' | 'peak'> | undefined;
  for (let offset = 12; offset + 8 <= bytes.length; ) {
    const size = view.getUint32(offset + 4, true);
    const body = offset + 8;
    if (tag(offset) === 'fmt ') {
      format = {
        format: view.getUint16(body, true),
        channels: view.getUint16(body + 2, true),
        sampleRate: view.getUint32(body + 4, true),
        bitsPerSample: view.getUint16(body + 14, true),
      };
    }
    if (tag(offset) === 'data' && format !== undefined) {
      const dataSize = Math.min(size, bytes.length - body);
      const sampleCount = Math.floor(dataSize / 2);
      let peak = 0;
      for (let i = 0; i < sampleCount && format.bitsPerSample === WAV_BITS_PER_SAMPLE; i += 1) {
        peak = Math.max(peak, Math.abs(view.getInt16(body + 2 * i, true)));
      }
      return { ...format, frames: dataSize / (format.channels * (format.bitsPerSample / 8)), peak };
    }
    offset = body + size + (size % 2);
  }
  throw new Error('the WAV has no fmt chunk followed by a data chunk');
}

async function welcomeWav(): Promise<WavInfo> {
  expect(TRAINER_WELCOME.url).toMatch(/^\/src\/assets\/sounds\/.+\.wav$/);
  const module: unknown = await import(/* @vite-ignore */ `${TRAINER_WELCOME.url}?inline`);
  if (!isInlineAsset(module)) {
    throw new Error('the welcome sound does not load as an inline asset');
  }
  const separator = module.default.indexOf(WAV_DATA_URL_SEPARATOR);
  expect(module.default.startsWith('data:audio/'), 'the welcome sound is an audio data URL').toBe(true);
  expect(separator, 'the welcome sound data URL is base64').toBeGreaterThan(0);
  const bytes = Uint8Array.from(atob(module.default.slice(separator + WAV_DATA_URL_SEPARATOR.length)), (char) => char.charCodeAt(0));
  return wavInfo(bytes);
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
    expectSelfContained(fighterSvgText());
  });
});

describe('FIGHTER arm poses', () => {
  it('have the shared names bjj-fighter-front-arm-up and bjj-fighter-back-arm-up', () => {
    expect(FIGHTER_FRONT_ARM_UP.key).toBe(FRONT_ARM_UP_KEY);
    expect(FIGHTER_BACK_ARM_UP.key).toBe(BACK_ARM_UP_KEY);
  });

  it('are two different self-contained SVGs of the fighter size with an orange gi', () => {
    const fighter = fighterSvgText();
    const front = imageSvgText(FIGHTER_FRONT_ARM_UP.url, 'FIGHTER_FRONT_ARM_UP');
    const back = imageSvgText(FIGHTER_BACK_ARM_UP.url, 'FIGHTER_BACK_ARM_UP');

    for (const [name, svg] of [['front arm up', front], ['back arm up', back]] as const) {
      expect(svg.trimStart(), `${name} is an SVG`).toMatch(/^(<\?xml[^>]*\?>\s*)?<svg[\s>]/);
      expect(svg, `${name} is a whole SVG`).toMatch(/<\/svg>\s*$/);
      expect(svgSize(svg), `${name} has the size of the fighter`).toEqual(svgSize(fighter));
      expect(fillColours(svg).some(isOrange), `${name} has an orange fill`).toBe(true);
      expectSelfContained(svg);
      expect(svg, `${name} differs from the fighter`).not.toBe(fighter);
    }
    expect(front, 'the two poses differ').not.toBe(back);
  });
});

describe('TRAINER_WELCOME', () => {
  it('has the shared name trainer-welcome', () => {
    expect(TRAINER_WELCOME.key).toBe(WELCOME_KEY);
  });

  it('points at a 16-bit PCM WAV in the game sounds whose length is durationMs within 50 ms', async () => {
    const wav = await welcomeWav();

    expect(wav.format, 'PCM').toBe(WAV_PCM_FORMAT);
    expect(wav.bitsPerSample).toBe(WAV_BITS_PER_SAMPLE);
    const lengthMs = (wav.frames * 1000) / wav.sampleRate;
    expect(Math.abs(TRAINER_WELCOME.durationMs - lengthMs), `durationMs ${TRAINER_WELCOME.durationMs}, WAV ${lengthMs.toFixed(1)} ms`).toBeLessThanOrEqual(
      DURATION_TOLERANCE_MS,
    );
  });

  it('holds a spoken phrase: between 1.5 and 6 seconds long and not silent', async () => {
    const wav = await welcomeWav();
    const lengthMs = (wav.frames * 1000) / wav.sampleRate;

    expect(lengthMs).toBeGreaterThanOrEqual(PHRASE_MIN_MS);
    expect(lengthMs).toBeLessThanOrEqual(PHRASE_MAX_MS);
    expect(wav.peak, 'peak sample of the recording').toBeGreaterThanOrEqual(SPEECH_PEAK_MIN);
  });
});

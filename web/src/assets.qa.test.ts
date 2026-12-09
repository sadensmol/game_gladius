import { describe, expect, it } from 'vitest';

import {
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
  TRAINER_WELCOME,
} from './assets';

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
const WELCOME_CODES = ['ka', 'ru', 'uk', 'en'] as const;
const WAV_DATA_URL_SEPARATOR = ';base64,';
const WAV_PCM_FORMAT = 1;
const WAV_BITS_PER_SAMPLE = 16;
const WAV_MONO = 1;
const DURATION_TOLERANCE_MS = 50;
// "Добро пожаловать в Гладиус! Я ваш тренер." and its three translations take about 3 to 4 s at a normal speaking rate
const PHRASE_MIN_MS = 1500;
const PHRASE_MAX_MS = 6000;
// a 16-bit recording of speech peaks far above this; a silent or near-silent file stays below it
const SPEECH_PEAK_MIN = 3000;
const ENGLISH_WELCOME_SHA256 = '41633e996f47c97d4a636a7f33ba17412536705ad50b5bd93cfc6761eb3c3fe2';
const SKIN_FILLS = ['#d9a47a', '#e0b48a'];
// the fighter's body frame is the frame of his head; in it the belt ends at y 252 and the gi's chest ends at x 260
const BELT_BOTTOM_Y = 252;
const CHEST_FRONT_X = 260;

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

type WelcomeCode = (typeof WELCOME_CODES)[number];

async function welcomeBytes(code: WelcomeCode): Promise<Uint8Array<ArrayBuffer>> {
  expect(TRAINER_WELCOME[code].url, `the ${code} welcome sound is a WAV of the game sounds`).toMatch(/^\/src\/assets\/sounds\/.+\.wav$/);
  const module: unknown = await import(/* @vite-ignore */ `${TRAINER_WELCOME[code].url}?inline`);
  if (!isInlineAsset(module)) {
    throw new Error(`the ${code} welcome sound does not load as an inline asset`);
  }
  const separator = module.default.indexOf(WAV_DATA_URL_SEPARATOR);
  expect(module.default.startsWith('data:audio/'), `the ${code} welcome sound is an audio data URL`).toBe(true);
  expect(separator, `the ${code} welcome sound data URL is base64`).toBeGreaterThan(0);
  return Uint8Array.from(atob(module.default.slice(separator + WAV_DATA_URL_SEPARATOR.length)), (char) => char.charCodeAt(0));
}

async function welcomeWav(code: WelcomeCode): Promise<WavInfo> {
  return wavInfo(await welcomeBytes(code));
}

type Matrix = readonly [number, number, number, number, number, number];
type Point = { x: number; y: number };
type SkinCircle = { centre: Point; r: number; transform: Matrix };
type Hands = { back: Point; front: Point; chinY: number };

const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5],
  ];
}

function invert(m: Matrix): Matrix {
  const det = m[0] * m[3] - m[1] * m[2];
  return [m[3] / det, -m[1] / det, -m[2] / det, m[0] / det, (m[2] * m[5] - m[3] * m[4]) / det, (m[1] * m[4] - m[0] * m[5]) / det];
}

function apply(m: Matrix, p: Point): Point {
  return { x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] };
}

function parseTransform(text: string | undefined): Matrix {
  let result = IDENTITY;
  for (const [, name, rawArgs] of (text ?? '').matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    const a = (rawArgs ?? '').trim().split(/[\s,]+/).map(Number);
    let step: Matrix | undefined;
    if (name === 'translate') {
      step = [1, 0, 0, 1, a[0] ?? 0, a[1] ?? 0];
    } else if (name === 'scale') {
      step = [a[0] ?? 1, 0, 0, a[1] ?? a[0] ?? 1, 0, 0];
    } else if (name === 'rotate') {
      const rad = ((a[0] ?? 0) * Math.PI) / 180;
      const [cx, cy] = [a[1] ?? 0, a[2] ?? 0];
      step = multiply(multiply([1, 0, 0, 1, cx, cy], [Math.cos(rad), Math.sin(rad), -Math.sin(rad), Math.cos(rad), 0, 0]), [1, 0, 0, 1, -cx, -cy]);
    } else if (name === 'matrix' && a.length === 6) {
      step = [a[0] ?? 1, a[1] ?? 0, a[2] ?? 0, a[3] ?? 1, a[4] ?? 0, a[5] ?? 0];
    }
    expect(step, `supported SVG transform ${name ?? ''}(${rawArgs ?? ''})`).toBeDefined();
    result = multiply(result, step ?? IDENTITY);
  }
  return result;
}

function attribute(tag: string, name: string): string | undefined {
  return new RegExp(`\\s${name}\\s*=\\s*"([^"]*)"`).exec(tag)?.[1];
}

function skinCircles(svg: string): SkinCircle[] {
  const stack: Matrix[] = [IDENTITY];
  const circles: SkinCircle[] = [];
  for (const [tag, closing, name, , selfClosing] of svg.matchAll(/<(\/?)(g|circle)\b([^>]*?)(\/?)>/g)) {
    const current = stack[stack.length - 1] ?? IDENTITY;
    if (closing === '/') {
      stack.pop();
      continue;
    }
    const own = multiply(current, parseTransform(attribute(tag, 'transform')));
    if (name === 'g') {
      if (selfClosing !== '/') {
        stack.push(own);
      }
      continue;
    }
    if (SKIN_FILLS.includes((attribute(tag, 'fill') ?? '').toLowerCase())) {
      circles.push({ centre: { x: Number(attribute(tag, 'cx') ?? 0), y: Number(attribute(tag, 'cy') ?? 0) }, r: Number(attribute(tag, 'r') ?? 0), transform: own });
    }
  }
  return circles;
}

// the head is the largest skin circle; the hands are the other two, the back hand drawn first, behind the body
function hands(svg: string, name: string): Hands {
  const circles = skinCircles(svg);
  const head = circles.reduce<SkinCircle | undefined>((big, c) => (big === undefined || c.r > big.r ? c : big), undefined);
  const others = circles.filter((c) => c !== head);
  expect(others.length, `${name} has a head and two hands`).toBe(2);
  const [back, front] = others;
  if (head === undefined || back === undefined || front === undefined) {
    throw new Error(`${name} has no head and two hands`);
  }
  const toBody = invert(head.transform);
  const inBody = (c: SkinCircle): Point => apply(toBody, apply(c.transform, c.centre));
  return { back: inBody(back), front: inBody(front), chinY: head.centre.y + head.r };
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

  it('keep every hand in front of the chest, between the chin and the belt', () => {
    for (const [name, url] of [
      ['front arm pose', FIGHTER_FRONT_ARM_UP.url],
      ['back arm pose', FIGHTER_BACK_ARM_UP.url],
    ] as const) {
      const pose = hands(imageSvgText(url, name), name);

      for (const [side, hand] of [
        ['back hand', pose.back],
        ['front hand', pose.front],
      ] as const) {
        const at = `${name}, ${side} at (${hand.x.toFixed(0)}, ${hand.y.toFixed(0)})`;
        expect(hand.y, `${at}: below the chin at y ${pose.chinY}, not above the head`).toBeGreaterThanOrEqual(pose.chinY);
        expect(hand.y, `${at}: above the bottom of the belt`).toBeLessThanOrEqual(BELT_BOTTOM_Y);
        expect(hand.x, `${at}: in front of the chest`).toBeGreaterThan(CHEST_FRONT_X);
      }
    }
  });

  it('swap which arm reaches forward: the front arm in the front arm pose, the back arm in the back arm pose', () => {
    const frontPose = hands(imageSvgText(FIGHTER_FRONT_ARM_UP.url, 'FIGHTER_FRONT_ARM_UP'), 'front arm pose');
    const backPose = hands(imageSvgText(FIGHTER_BACK_ARM_UP.url, 'FIGHTER_BACK_ARM_UP'), 'back arm pose');

    expect(frontPose.front.x, 'front arm pose: the front hand is further forward than the back hand').toBeGreaterThan(frontPose.back.x);
    expect(backPose.back.x, 'back arm pose: the back hand is further forward than the front hand').toBeGreaterThan(backPose.front.x);
  });
});

describe('TRAINER_WELCOME', () => {
  for (const code of WELCOME_CODES) {
    it(`${code}: has the shared name trainer-welcome-${code}`, () => {
      expect(TRAINER_WELCOME[code].key).toBe(`trainer-welcome-${code}`);
    });

    it(`${code}: points at a 16-bit mono PCM WAV in the game sounds whose length is durationMs within 50 ms`, async () => {
      const wav = await welcomeWav(code);

      expect(wav.format, 'PCM').toBe(WAV_PCM_FORMAT);
      expect(wav.bitsPerSample).toBe(WAV_BITS_PER_SAMPLE);
      expect(wav.channels, 'mono').toBe(WAV_MONO);
      const lengthMs = (wav.frames * 1000) / wav.sampleRate;
      expect(
        Math.abs(TRAINER_WELCOME[code].durationMs - lengthMs),
        `durationMs ${TRAINER_WELCOME[code].durationMs}, WAV ${lengthMs.toFixed(1)} ms`,
      ).toBeLessThanOrEqual(DURATION_TOLERANCE_MS);
    });

    it(`${code}: holds a spoken phrase: between 1.5 and 6 seconds long and not silent`, async () => {
      const wav = await welcomeWav(code);
      const lengthMs = (wav.frames * 1000) / wav.sampleRate;

      expect(lengthMs).toBeGreaterThanOrEqual(PHRASE_MIN_MS);
      expect(lengthMs).toBeLessThanOrEqual(PHRASE_MAX_MS);
      expect(wav.peak, 'peak sample of the recording').toBeGreaterThanOrEqual(SPEECH_PEAK_MIN);
    });
  }

  it('holds four own recordings, none of them the old English phrase', async () => {
    const hashes: string[] = [];
    for (const code of WELCOME_CODES) {
      hashes.push(await sha256Hex(await welcomeBytes(code)));
    }

    expect(new Set(hashes).size, 'four different recordings').toBe(WELCOME_CODES.length);
    expect(hashes).not.toContain(ENGLISH_WELCOME_SHA256);
  });
});

type ImageAsset = { readonly key: string; readonly url: string };

const ALL_ASSETS: readonly ImageAsset[] = [
  LOGO,
  FIGHTER,
  FIGHTER_FRONT_ARM_UP,
  FIGHTER_BACK_ARM_UP,
  TRAINER_WELCOME.ka,
  TRAINER_WELCOME.ru,
  TRAINER_WELCOME.uk,
  TRAINER_WELCOME.en,
  GIRL,
  BOY,
  PET_CAT,
  PET_DOG,
  PET_RABBIT,
  BELT_WHITE,
  BELT_GREY_WHITE,
  KIMONO,
];

function expectOwnSelfContainedSvgs(assets: readonly (readonly [string, ImageAsset])[]): void {
  const texts: string[] = [];
  for (const [name, asset] of assets) {
    expect(asset.key, `${name} has a shared name`).not.toBe('');
    expect(ALL_ASSETS.filter((a) => a.key === asset.key), `${name} has a shared name no other asset uses`).toHaveLength(1);
    const svg = imageSvgText(asset.url, name);
    expect(svg.trimStart(), `${name} is an SVG`).toMatch(/^(<\?xml[^>]*\?>\s*)?<svg[\s>]/);
    expect(svg, `${name} is a whole SVG`).toMatch(/<\/svg>\s*$/);
    expectSelfContained(svg);
    texts.push(svg);
  }
  expect(new Set(texts).size, 'each picture is its own drawing').toBe(assets.length);
}

describe('character setup pictures', () => {
  it('draw a girl and a boy as two own self-contained SVGs (AC2)', () => {
    expectOwnSelfContainedSvgs([
      ['GIRL', GIRL],
      ['BOY', BOY],
    ]);
  });

  it('draw a white belt and a grey-white belt as two own self-contained SVGs (AC5)', () => {
    expectOwnSelfContainedSvgs([
      ['BELT_WHITE', BELT_WHITE],
      ['BELT_GREY_WHITE', BELT_GREY_WHITE],
    ]);
  });

  it('draw a cat, a dog and a rabbit as three own self-contained SVGs (AC7)', () => {
    expectOwnSelfContainedSvgs([
      ['PET_CAT', PET_CAT],
      ['PET_DOG', PET_DOG],
      ['PET_RABBIT', PET_RABBIT],
    ]);
  });

  it('draw the kimono as its own self-contained SVG (AC8)', () => {
    expectOwnSelfContainedSvgs([['KIMONO', KIMONO]]);
  });
});

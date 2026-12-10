import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { clockStripHeight } from './clock-place';
import { TitleScene } from './title';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Scene: class {
    constructor(_config: unknown) {}
  },
}));

const LOGO_KEY = 'gladius-logo';
const FIGHTER_KEY = 'bjj-fighter';
const TITLE = 'GLADIUS';
// the subtitle and the language buttons as a first launch shows them, in Georgian
const SUBTITLE = 'BJJ ვარჯიში და სწავლება';
const LANGUAGE_NAMES = ['ქართული', 'Русский', 'Українська', 'English'];
const BUILD = 'game_gladius sha-abc1234';
const WHITE = '#ffffff';
const MIN_CONTRAST = 4.5;
const VERSION_MARGIN = 12;
const VERSION_FONT_SIZE = 12;
const LOGO_BASE_SIZE = 340;
const FIGHTER_BASE_SIZE = 180;
const TITLE_BASE_FONT = 64;
const SUBTITLE_BASE_FONT = 24;
const COLUMN_WIDTH = 400;
// the row of language buttons sits on top of the column and moves every other item down
const LANGUAGE_ROW_HEIGHT = 56;
const COLUMN_HEIGHT = 720 + LANGUAGE_ROW_HEIGHT;
const LOGO_TOP = LANGUAGE_ROW_HEIGHT + 40;
const TITLE_Y = LOGO_TOP + 340 + 60;
const SUBTITLE_Y = LOGO_TOP + 340 + 120;
const FIGHTER_TOP = LANGUAGE_ROW_HEIGHT + 525;
const SHOWN_TEXTS = 3 + LANGUAGE_NAMES.length;
const MAX_SCALE = 2;
const NARROW_WINDOW_WIDTH = 800;
const VERSION_STRIP = 30;
const SIZE_TOLERANCE = 1;
const RESIZE_TIMEOUT_MS = 500;
// a rendered line is taller than its font size; 1.2 is the usual line height of a sans-serif font
const LINE_HEIGHT = 1.2;
// a monospace glyph is about 0.6 of its font size wide; the same ratio bounds most sans-serif text
const GLYPH_WIDTH = 0.6;

type WindowSize = { width: number; height: number };

const WINDOW_GRID: readonly WindowSize[] = [
  { width: 320, height: 480 },
  { width: 360, height: 640 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
  { width: 768, height: 1024 },
  { width: 1280, height: 720 },
  { width: 1366, height: 768 },
  { width: 1920, height: 1080 },
  { width: 2560, height: 1080 },
  { width: 3840, height: 2160 },
];

const EXTREME_WINDOWS: readonly WindowSize[] = [
  { width: 320, height: 480 },
  { width: 480, height: 320 },
  { width: 320, height: 2160 },
  { width: 3840, height: 480 },
  { width: 2160, height: 3840 },
  { width: 3840, height: 2160 },
];

type ShownImage = { key: string; x: number; y: number; width: number; height: number };
type ShownText = { x: number; y: number; text: string; fontSize: number; originX: number; originY: number; color: string };
type Box = { left: number; top: number; right: number; bottom: number };
type ResizeListener = { handler: (...args: unknown[]) => void; context: unknown };
type TextStyle = { fontSize?: string | number; color?: string };

type FakeScene = {
  images: ShownImage[];
  texts: ShownText[];
  resize: (size: WindowSize) => void;
};

// the greeting on a tap is tested in title-tap.qa.test.ts; here the tap, sound and timer parts only have to exist
const idleTimer = { remove: () => undefined, destroy: () => undefined };
const idleSound = { play: () => true, stop: () => true, destroy: () => undefined, on: () => idleSound, once: () => idleSound, off: () => idleSound };
const idleScenePlugins = {
  input: { on: () => undefined, once: () => undefined, off: () => undefined, setDefaultCursor: () => undefined },
  sound: { mute: false, locked: false, play: () => true, add: () => idleSound, on: () => undefined, once: () => undefined, off: () => undefined },
  cache: { audio: { exists: () => true, has: () => true, get: () => ({}) } },
  time: { now: 0, addEvent: () => idleTimer, delayedCall: () => idleTimer, removeEvent: () => undefined, removeAllEvents: () => undefined },
  scene: { start: () => undefined },
};

function fontSizeOf(size: string | number): number {
  return typeof size === 'number' ? size : Number.parseFloat(size);
}

// any method this test does not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

function startScene(size: WindowSize): FakeScene {
  const listeners: ResizeListener[] = [];
  const scale = {
    width: size.width,
    height: size.height,
    gameSize: { width: size.width, height: size.height },
    on: (event: string, handler: (...args: unknown[]) => void, context?: unknown) => {
      if (event === 'resize') {
        listeners.push({ handler, context });
      }
      return scale;
    },
    off: () => scale,
  };
  const fake: FakeScene = {
    images: [],
    texts: [],
    resize: ({ width, height }) => {
      const previous = { width: scale.width, height: scale.height };
      scale.width = width;
      scale.height = height;
      scale.gameSize = { width, height };
      for (const listener of listeners) {
        listener.handler.call(listener.context, { width, height }, { width, height }, { width, height }, previous.width, previous.height);
      }
    },
  };
  const scene = new TitleScene();
  Object.assign(scene, {
    ...idleScenePlugins,
    scale,
    events: { on: () => undefined, once: () => undefined, off: () => undefined },
    load: { image: () => undefined, svg: () => undefined, audio: () => undefined },
    add: new Proxy(
      {
        image: (x: number, y: number, key: string) => {
          const image: ShownImage = { key, x, y, width: 0, height: 0 };
          fake.images.push(image);
          const handle = {
            setDisplaySize: (width: number, height: number) => {
              image.width = width;
              image.height = height;
              return handle;
            },
            setPosition: (newX: number, newY?: number) => {
              image.x = newX;
              image.y = newY ?? newX;
              return handle;
            },
            setOrigin: () => handle,
            setInteractive: () => handle,
            disableInteractive: () => handle,
            setTexture: () => handle,
            on: () => handle,
            once: () => handle,
            off: () => handle,
          };
          return withFallback(handle);
        },
        text: (x: number, y: number, text: string, style: TextStyle) => {
          const shown: ShownText = {
            x,
            y,
            text,
            fontSize: fontSizeOf(style.fontSize ?? 0),
            originX: 0,
            originY: 0,
            color: style.color ?? '',
          };
          fake.texts.push(shown);
          const handle = {
            setOrigin: (originX: number, originY?: number) => {
              shown.originX = originX;
              shown.originY = originY ?? originX;
              return handle;
            },
            setText: (value: string) => {
              shown.text = value;
              return handle;
            },
            setPosition: (newX: number, newY?: number) => {
              shown.x = newX;
              shown.y = newY ?? newX;
              return handle;
            },
            setFontSize: (value: string | number) => {
              shown.fontSize = fontSizeOf(value);
              return handle;
            },
            setColor: (value: string) => {
              shown.color = value;
              return handle;
            },
            setStyle: (value: TextStyle) => {
              shown.fontSize = value.fontSize === undefined ? shown.fontSize : fontSizeOf(value.fontSize);
              shown.color = value.color ?? shown.color;
              return handle;
            },
            setInteractive: () => handle,
            disableInteractive: () => handle,
            on: () => handle,
            once: () => handle,
            off: () => handle,
            get width(): number {
              return shown.text.length * shown.fontSize * GLYPH_WIDTH;
            },
            get height(): number {
              return shown.fontSize * LINE_HEIGHT;
            },
          };
          return withFallback(handle);
        },
      },
      // the language buttons draw boxes and frames that this test does not check
      { get: (target, property) => (property in target ? Reflect.get(target, property) : () => withFallback({})) },
    ),
  });
  scene.preload();
  scene.create();
  return fake;
}

async function startSceneWithVersion(size: WindowSize): Promise<FakeScene> {
  const fake = startScene(size);
  await vi.waitFor(() => {
    expect(fake.texts.some((t) => t.text === BUILD)).toBe(true);
  });
  return fake;
}

function textNamed(fake: FakeScene, text: string): ShownText {
  const shown = fake.texts.find((t) => t.text === text);
  if (shown === undefined) {
    throw new Error(`text "${text}" is not shown`);
  }
  return shown;
}

function imageNamed(fake: FakeScene, key: string): ShownImage {
  const shown = fake.images.find((i) => i.key === key);
  if (shown === undefined) {
    throw new Error(`image "${key}" is not shown`);
  }
  return shown;
}

function imageBox(i: ShownImage): Box {
  return { left: i.x - i.width / 2, top: i.y - i.height / 2, right: i.x + i.width / 2, bottom: i.y + i.height / 2 };
}

function textBox(t: ShownText): Box {
  const width = t.text.length * t.fontSize * GLYPH_WIDTH;
  const height = t.fontSize * LINE_HEIGHT;
  return { left: t.x - t.originX * width, top: t.y - t.originY * height, right: t.x + (1 - t.originX) * width, bottom: t.y + (1 - t.originY) * height };
}

function overlaps(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

function sizeName({ width, height }: WindowSize): string {
  return `${width}x${height}`;
}

// the strip at the top of the window that belongs to the clock
function clockStrip(size: WindowSize): number {
  const strip = clockStripHeight(size.width, size.height);
  expect(strip, `${sizeName(size)}: place for the clock`).toBeGreaterThan(0);
  return strip;
}

function expectColumnFits(fake: FakeScene, size: WindowSize): void {
  const at = sizeName(size);
  const strip = clockStrip(size);
  const logo = imageNamed(fake, LOGO_KEY);
  const fighter = imageNamed(fake, FIGHTER_KEY);
  const title = textNamed(fake, TITLE);
  const subtitle = textNamed(fake, SUBTITLE);
  const version = textNamed(fake, BUILD);

  for (const [name, x] of [['logo', logo.x], ['title', title.x], ['subtitle', subtitle.x], ['fighter', fighter.x]] as const) {
    expect(x, `${at}: ${name} is centred horizontally`).toBeCloseTo(size.width / 2, 5);
  }
  expect(title.originX, `${at}: title origin`).toBe(0.5);
  expect(subtitle.originX, `${at}: subtitle origin`).toBe(0.5);

  const boxes: [string, Box][] = [
    ['logo', imageBox(logo)],
    ['title', textBox(title)],
    ['subtitle', textBox(subtitle)],
    ['fighter', imageBox(fighter)],
    ['version', textBox(version)],
    ...LANGUAGE_NAMES.map((name): [string, Box] => [`language button ${name}`, textBox(textNamed(fake, name))]),
  ];
  for (const [name, box] of boxes) {
    expect(box.left, `${at}: ${name} left edge inside the window`).toBeGreaterThanOrEqual(0);
    expect(box.top, `${at}: ${name} top edge below the clock`).toBeGreaterThanOrEqual(strip);
    expect(box.right, `${at}: ${name} right edge inside the window`).toBeLessThanOrEqual(size.width);
    expect(box.bottom, `${at}: ${name} bottom edge inside the window`).toBeLessThanOrEqual(size.height);
  }
  for (const [i, [nameA, boxA]] of boxes.entries()) {
    for (const [nameB, boxB] of boxes.slice(i + 1)) {
      expect(overlaps(boxA, boxB), `${at}: ${nameA} overlaps ${nameB}`).toBe(false);
    }
  }
  for (const name of LANGUAGE_NAMES) {
    expect(textBox(textNamed(fake, name)).bottom, `${at}: language button ${name} is above the logo`).toBeLessThanOrEqual(imageBox(logo).top);
  }
  const columnOrder = boxes.slice(0, 4);
  for (const [i, [name, box]] of columnOrder.slice(1).entries()) {
    const [aboveName, above] = columnOrder[i] ?? ['', box];
    expect(box.top, `${at}: ${name} is below ${aboveName}`).toBeGreaterThanOrEqual(above.bottom);
  }
}

function expectedColumnScale(size: WindowSize): number {
  const { width, height } = size;
  const usableHeight = height - clockStrip(size) - (width < NARROW_WINDOW_WIDTH ? VERSION_STRIP : 0);
  return Math.min(width / COLUMN_WIDTH, usableHeight / COLUMN_HEIGHT, MAX_SCALE);
}

function expectColumnScaled(fake: FakeScene, size: WindowSize): void {
  const at = sizeName(size);
  const k = expectedColumnScale(size);
  const measured: [string, number, number][] = [
    ['logo width', imageNamed(fake, LOGO_KEY).width, LOGO_BASE_SIZE * k],
    ['logo height', imageNamed(fake, LOGO_KEY).height, LOGO_BASE_SIZE * k],
    ['fighter width', imageNamed(fake, FIGHTER_KEY).width, FIGHTER_BASE_SIZE * k],
    ['title font size', textNamed(fake, TITLE).fontSize, TITLE_BASE_FONT * k],
    ['subtitle font size', textNamed(fake, SUBTITLE).fontSize, SUBTITLE_BASE_FONT * k],
  ];
  for (const [name, actual, expected] of measured) {
    expect(Math.abs(actual - expected), `${at}: ${name} ${actual}, expected about ${expected.toFixed(1)}`).toBeLessThanOrEqual(SIZE_TOLERANCE);
  }
}

function expectVersionInCorner(fake: FakeScene, size: WindowSize): void {
  const at = sizeName(size);
  expect(textNamed(fake, BUILD), `${at}: version in the bottom-right corner`).toMatchObject({
    x: size.width - VERSION_MARGIN,
    y: size.height - VERSION_MARGIN,
    fontSize: VERSION_FONT_SIZE,
    originX: 1,
    originY: 1,
  });
}

function relativeLuminance(hex: string): number {
  const match = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(hex.trim());
  if (match?.[1] === undefined) {
    throw new Error(`colour "${hex}" is not a hex colour`);
  }
  const digits = match[1].length === 3 ? Array.from(match[1], (d) => `${d}${d}`).join('') : match[1];
  const [r, g, b] = [0, 2, 4].map((i) => {
    const channel = Number.parseInt(digits.slice(i, i + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * (r ?? 0) + 0.7152 * (g ?? 0) + 0.0722 * (b ?? 0);
}

function contrastRatio(a: string, b: string): number {
  const [light, dark] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x);
  return ((light ?? 0) + 0.05) / ((dark ?? 0) + 0.05);
}

describe('TitleScene layout', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn(async () => new Response(`${BUILD}\n`));
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the title in black', () => {
    const fake = startScene({ width: 1280, height: 720 });

    expect(relativeLuminance(textNamed(fake, TITLE).color), `title colour ${textNamed(fake, TITLE).color}`).toBe(0);
  });

  it('shows every title-screen text with contrast at least 4.5:1 on white', async () => {
    const fake = await startSceneWithVersion({ width: 1280, height: 720 });

    for (const text of [TITLE, SUBTITLE, BUILD]) {
      const color = textNamed(fake, text).color;
      expect(contrastRatio(color, WHITE), `"${text}" colour ${color} on white`).toBeGreaterThanOrEqual(MIN_CONTRAST);
    }
  });

  it('keeps the column centred, inside the window and free of overlaps for common window sizes', async () => {
    for (const size of WINDOW_GRID) {
      const fake = await startSceneWithVersion(size);

      expectColumnFits(fake, size);
    }
  });

  it('keeps the column centred, inside the window and free of overlaps at the extreme window sizes', async () => {
    for (const size of EXTREME_WINDOWS) {
      const fake = await startSceneWithVersion(size);

      expectColumnFits(fake, size);
    }
  });

  it('scales the column to the largest size that fits a phone and a full-HD window', () => {
    for (const size of [
      { width: 390, height: 844 },
      { width: 1920, height: 1080 },
    ]) {
      expectColumnScaled(startScene(size), size);
    }
  });

  it('caps the column at twice its size and shrinks it to the height of a short window', () => {
    for (const size of [
      { width: 3840, height: 2160 },
      { width: 3840, height: 480 },
      { width: 320, height: 480 },
    ]) {
      expectColumnScaled(startScene(size), size);
    }
  });

  it('moves the version to the new bottom-right corner after a resize', async () => {
    const fake = await startSceneWithVersion({ width: 1280, height: 720 });
    const size = { width: 1920, height: 1080 };

    fake.resize(size);

    await vi.waitFor(() => expectVersionInCorner(fake, size), { timeout: RESIZE_TIMEOUT_MS });
  });

  it('keeps the version in the corner after resizes to the smallest and the largest window', async () => {
    const fake = await startSceneWithVersion({ width: 1280, height: 720 });

    for (const size of [
      { width: 320, height: 480 },
      { width: 3840, height: 2160 },
    ]) {
      fake.resize(size);

      await vi.waitFor(() => expectVersionInCorner(fake, size), { timeout: RESIZE_TIMEOUT_MS });
    }
  });

  it('lays the screen out again for the new size after a resize, without a new version request', async () => {
    const fake = await startSceneWithVersion({ width: 1280, height: 720 });
    const size = { width: 390, height: 844 };

    fake.resize(size);

    await vi.waitFor(
      () => {
        expectColumnFits(fake, size);
        expectColumnScaled(fake, size);
      },
      { timeout: RESIZE_TIMEOUT_MS },
    );
    expect(fake.images).toHaveLength(2);
    expect(fake.texts).toHaveLength(SHOWN_TEXTS);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('lays the screen out again on each rotation of a phone, back and forth', async () => {
    const portrait = { width: 390, height: 844 };
    const landscape = { width: 844, height: 390 };
    const fake = await startSceneWithVersion(portrait);

    for (const size of [landscape, portrait, landscape, portrait, landscape]) {
      fake.resize(size);

      await vi.waitFor(
        () => {
          expectColumnFits(fake, size);
          expectColumnScaled(fake, size);
          expectVersionInCorner(fake, size);
        },
        { timeout: RESIZE_TIMEOUT_MS },
      );
    }
    expect(fake.images).toHaveLength(2);
    expect(fake.texts).toHaveLength(SHOWN_TEXTS);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('returns every item to its 1280x720 place and size when the window comes back to 1280x720', async () => {
    const fake = await startSceneWithVersion({ width: 390, height: 844 });

    fake.resize({ width: 1280, height: 720 });

    await vi.waitFor(
      () => {
        const k = expectedColumnScale({ width: 1280, height: 720 });
        const top = clockStrip({ width: 1280, height: 720 });
        const logo = imageNamed(fake, LOGO_KEY);
        expect(logo).toMatchObject({ key: LOGO_KEY, x: 640 });
        expect(logo.width).toBeCloseTo(LOGO_BASE_SIZE * k, 5);
        expect(logo.height).toBeCloseTo(LOGO_BASE_SIZE * k, 5);
        expect(logo.y).toBeCloseTo(top + k * (LOGO_TOP + LOGO_BASE_SIZE / 2), 5);
        expect(textNamed(fake, TITLE)).toMatchObject({ x: 640, originX: 0.5, originY: 0.5 });
        expect(textNamed(fake, TITLE).y).toBeCloseTo(top + k * TITLE_Y, 5);
        expect(textNamed(fake, TITLE).fontSize).toBeCloseTo(TITLE_BASE_FONT * k, 5);
        expect(textNamed(fake, SUBTITLE)).toMatchObject({ x: 640, originX: 0.5, originY: 0.5 });
        expect(textNamed(fake, SUBTITLE).y).toBeCloseTo(top + k * SUBTITLE_Y, 5);
        expect(textNamed(fake, SUBTITLE).fontSize).toBeCloseTo(SUBTITLE_BASE_FONT * k, 5);
        const fighter = imageNamed(fake, FIGHTER_KEY);
        expect(fighter).toMatchObject({ key: FIGHTER_KEY, x: 640 });
        expect(fighter.width).toBeCloseTo(FIGHTER_BASE_SIZE * k, 5);
        expect(fighter.height).toBeCloseTo(FIGHTER_BASE_SIZE * k, 5);
        expect(fighter.y).toBeCloseTo(top + k * (FIGHTER_TOP + FIGHTER_BASE_SIZE / 2), 5);
        expect(textNamed(fake, BUILD)).toMatchObject({ x: 1268, y: 708, fontSize: 12, originX: 1, originY: 1 });
      },
      { timeout: RESIZE_TIMEOUT_MS },
    );
  });
});

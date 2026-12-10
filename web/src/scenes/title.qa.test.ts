import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FIGHTER, LOGO } from '../assets';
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

const CANVAS_WIDTH = 1280;
const CANVAS_HEIGHT = 720;
const LOGO_KEY = 'gladius-logo';
const LOGO_URL = '/src/assets/images/gladius-logo.png';
const FIGHTER_KEY = 'bjj-fighter';
const TITLE = 'GLADIUS';
// the subtitle in Georgian, the language of a first launch
const SUBTITLE = 'BJJ ვარჯიში და სწავლება';
const BUILD = 'game_gladius sha-abc1234';
// a rendered line is taller than its font size; 1.2 is the usual line height of a sans-serif font
const LINE_HEIGHT = 1.2;
// a monospace glyph is about 0.6 of its font size wide; the same ratio bounds most sans-serif text
const GLYPH_WIDTH = 0.6;
// the column of the intro screen: the row of language buttons on top, then the logo, the title, the subtitle and the fighter
const LANGUAGE_ROW_HEIGHT = 56;
const COLUMN_HEIGHT = 720 + LANGUAGE_ROW_HEIGHT;
const LOGO_TOP = LANGUAGE_ROW_HEIGHT + 40;
const LOGO_SIZE = 340;
const TITLE_Y = LOGO_TOP + LOGO_SIZE + 60;
const SUBTITLE_Y = LOGO_TOP + LOGO_SIZE + 120;

type LoadedImage = { key: string; url: string };
type ShownImage = { key: string; x: number; y: number; width: number; height: number };
type ShownText = { x: number; y: number; text: string; fontSize: number; originX: number; originY: number };
type Box = { left: number; top: number; right: number; bottom: number };

type FakeScene = { loaded: LoadedImage[]; images: ShownImage[]; texts: ShownText[] };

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

// any method this test does not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

function startScene(): FakeScene {
  const fake: FakeScene = { loaded: [], images: [], texts: [] };
  const scene = new TitleScene();
  Object.assign(scene, {
    ...idleScenePlugins,
    scale: { width: CANVAS_WIDTH, height: CANVAS_HEIGHT, on: () => undefined, off: () => undefined },
    events: { on: () => undefined, once: () => undefined, off: () => undefined },
    load: {
      image: (key: string, url: string) => {
        fake.loaded.push({ key, url });
      },
      svg: (key: string, url: string) => {
        fake.loaded.push({ key, url });
      },
      audio: () => undefined,
    },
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
            setPosition: (x: number, y?: number) => {
              image.x = x;
              image.y = y ?? x;
              return handle;
            },
            setInteractive: () => handle,
            disableInteractive: () => handle,
            setTexture: () => handle,
            on: () => handle,
            once: () => handle,
            off: () => handle,
          };
          return withFallback(handle);
        },
        text: (x: number, y: number, text: string, style: { fontSize: string }) => {
          const shown: ShownText = { x, y, text, fontSize: Number.parseFloat(style.fontSize), originX: 0, originY: 0 };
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
            setFontSize: (size: string | number) => {
              shown.fontSize = typeof size === 'number' ? size : Number.parseFloat(size);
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

function textNamed(fake: FakeScene, text: string): ShownText {
  const shown = fake.texts.find((t) => t.text === text);
  expect(shown, `text "${text}" is shown`).toBeDefined();
  if (shown === undefined) {
    throw new Error(`text "${text}" is not shown`);
  }
  return shown;
}

function imageNamed(fake: FakeScene, key: string): ShownImage {
  const shown = fake.images.find((i) => i.key === key);
  expect(shown, `image "${key}" is shown`).toBeDefined();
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
  return { left: t.x - t.originX * width, top: textTop(t), right: t.x + (1 - t.originX) * width, bottom: textBottom(t) };
}

function overlaps(a: Box, b: Box): boolean {
  return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
}

function textTop(t: ShownText): number {
  return t.y - t.originY * t.fontSize * LINE_HEIGHT;
}

function textBottom(t: ShownText): number {
  return t.y + (1 - t.originY) * t.fontSize * LINE_HEIGHT;
}

describe('TitleScene', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', async () => new Response(`${BUILD}\n`));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads the logo by its shared name before it draws', () => {
    const fake = startScene();

    expect(fake.loaded.filter((l) => l.key === LOGO_KEY)).toEqual([{ key: LOGO_KEY, url: LOGO_URL }]);
    expect(LOGO.url).toBe(LOGO_URL);
  });

  it('shows the logo square, centred horizontally and fully on the canvas', () => {
    const fake = startScene();

    expect(fake.images.filter((i) => i.key === LOGO_KEY)).toHaveLength(1);
    const logo = imageNamed(fake, LOGO_KEY);
    expect(logo.x).toBe(CANVAS_WIDTH / 2);
    expect(logo.width).toBeGreaterThan(0);
    expect(logo.height).toBe(logo.width);
    expect(logo.y - logo.height / 2).toBeGreaterThanOrEqual(0);
    expect(logo.y + logo.height / 2).toBeLessThanOrEqual(CANVAS_HEIGHT);
  });

  it('shows the title and then the subtitle centred below the logo, with no overlap', () => {
    const fake = startScene();
    const logoBottom = imageBox(imageNamed(fake, LOGO_KEY)).bottom;

    const title = textNamed(fake, TITLE);
    const subtitle = textNamed(fake, SUBTITLE);

    expect(title.x).toBe(CANVAS_WIDTH / 2);
    expect(title.originX).toBe(0.5);
    expect(subtitle.x).toBe(CANVAS_WIDTH / 2);
    expect(subtitle.originX).toBe(0.5);
    expect(textTop(title)).toBeGreaterThan(logoBottom);
    expect(textTop(subtitle)).toBeGreaterThan(textBottom(title));
    expect(textBottom(subtitle)).toBeLessThanOrEqual(CANVAS_HEIGHT);
  });

  it('shows the build version in the bottom-right corner', async () => {
    const fake = startScene();

    await vi.waitFor(() => {
      expect(fake.texts.some((t) => t.text === BUILD)).toBe(true);
    });
    const version = textNamed(fake, BUILD);
    expect(version.originX).toBe(1);
    expect(version.originY).toBe(1);
    expect(version.x).toBeGreaterThan(CANVAS_WIDTH - 50);
    expect(version.y).toBeGreaterThan(CANVAS_HEIGHT - 50);
  });

  it('loads the fighter by its shared name before it draws', () => {
    const fake = startScene();

    expect(FIGHTER.key).toBe(FIGHTER_KEY);
    expect(fake.loaded).toContainEqual({ key: FIGHTER_KEY, url: FIGHTER.url });
  });

  it('shows the fighter centred horizontally below the logo and under the subtitle', () => {
    const fake = startScene();

    const fighter = imageNamed(fake, FIGHTER_KEY);
    const fighterBox = imageBox(fighter);
    expect(fighter.x).toBe(CANVAS_WIDTH / 2);
    expect(fighter.width).toBeGreaterThan(0);
    expect(fighter.height).toBeGreaterThan(0);
    expect(fighterBox.top).toBeGreaterThan(imageBox(imageNamed(fake, LOGO_KEY)).bottom);
    expect(fighterBox.top).toBeGreaterThan(textBottom(textNamed(fake, SUBTITLE)));
  });

  it('shows the fighter fully on the canvas, overlapping no logo, title, subtitle or version', async () => {
    const fake = startScene();
    await vi.waitFor(() => {
      expect(fake.texts.some((t) => t.text === BUILD)).toBe(true);
    });

    const fighterBox = imageBox(imageNamed(fake, FIGHTER_KEY));
    expect(fighterBox.left).toBeGreaterThanOrEqual(0);
    expect(fighterBox.top).toBeGreaterThanOrEqual(0);
    expect(fighterBox.right).toBeLessThanOrEqual(CANVAS_WIDTH);
    expect(fighterBox.bottom).toBeLessThanOrEqual(CANVAS_HEIGHT);
    expect(overlaps(fighterBox, imageBox(imageNamed(fake, LOGO_KEY))), 'fighter overlaps the logo').toBe(false);
    for (const text of [TITLE, SUBTITLE, BUILD]) {
      expect(overlaps(fighterBox, textBox(textNamed(fake, text))), `fighter overlaps "${text}"`).toBe(false);
    }
  });

  it('keeps the logo, title, subtitle and version at their places and sizes while it shows the fighter', async () => {
    const fake = startScene();
    await vi.waitFor(() => {
      expect(fake.texts.some((t) => t.text === BUILD)).toBe(true);
    });

    expect(fake.images.map((i) => i.key)).toContain(FIGHTER_KEY);
    // the column fills the canvas height below the clock
    const top = clockStripHeight(CANVAS_WIDTH, CANVAS_HEIGHT);
    expect(top, 'place for the clock').toBeGreaterThan(0);
    const scale = (CANVAS_HEIGHT - top) / COLUMN_HEIGHT;
    const logo = imageNamed(fake, LOGO_KEY);
    expect(logo.x).toBe(640);
    expect(logo.width).toBeCloseTo(LOGO_SIZE * scale, 5);
    expect(logo.height).toBeCloseTo(LOGO_SIZE * scale, 5);
    expect(logo.y).toBeCloseTo(top + scale * (LOGO_TOP + LOGO_SIZE / 2), 5);
    expect(textNamed(fake, TITLE)).toMatchObject({ x: 640, originX: 0.5, originY: 0.5 });
    expect(textNamed(fake, TITLE).y).toBeCloseTo(top + scale * TITLE_Y, 5);
    expect(textNamed(fake, TITLE).fontSize).toBeCloseTo(64 * scale, 5);
    expect(textNamed(fake, SUBTITLE)).toMatchObject({ x: 640, originX: 0.5, originY: 0.5 });
    expect(textNamed(fake, SUBTITLE).y).toBeCloseTo(top + scale * SUBTITLE_Y, 5);
    expect(textNamed(fake, SUBTITLE).fontSize).toBeCloseTo(24 * scale, 5);
    expect(textNamed(fake, BUILD)).toMatchObject({ x: 1268, y: 708, fontSize: 12, originX: 1, originY: 1 });
  });
});

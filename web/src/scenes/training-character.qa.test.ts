import { describe, expect, it, vi } from 'vitest';

import { BED, BEDSIDE_TABLE, DOOR, ROOM_FLOOR, ROOM_WALLPAPER, TOILET_DOOR } from '../assets';
import type { Character, Gender } from '../character';
import { TrainingScene } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const CHARACTER_KEY = 'character';
const ROOM_WIDTH = 800;
const ROOM_HEIGHT = 600;
const WALL_HEIGHT = 420;
const FLOOR_HEIGHT = 180;
const FLOOR_LINE = 550;
const RASTER_SCALE = 2;
// left, right, up, the character settings and the hands of the bedside table, the bed and the two doors
const BUTTONS = 8;
const BED_SHAPE = 360 / 180;
const TOLERANCE = 0.5;

const YOUNGEST_AGE = 3;
const CHILD_AGE = 10;
const LAST_CHILD_AGE = 17;
const FIRST_ADULT_AGE = 18;
const ADULT_AGE = 30;
const OLDEST_AGE = 50;
const EVERY_AGE = [YOUNGEST_AGE, CHILD_AGE, LAST_CHILD_AGE, FIRST_ADULT_AGE, ADULT_AGE, OLDEST_AGE];

type WindowSize = { readonly width: number; readonly height: number };
type Box = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
type Part = 'wallpaper' | 'floor' | 'bedsideTable' | 'bed';
type Picture = { readonly key: string; readonly url: string };

const LANDSCAPE_DESKTOP: WindowSize = { width: 1280, height: 720 };
const PORTRAIT_PHONE: WindowSize = { width: 720, height: 1280 };
const VERY_WIDE: WindowSize = { width: 3840, height: 480 };

// back to front, in the 800x600 room
const PARTS: readonly { readonly part: Part; readonly box: Box }[] = [
  { part: 'wallpaper', box: { x: 0, y: 0, width: 800, height: 420 } },
  { part: 'floor', box: { x: 0, y: 420, width: 800, height: 180 } },
  { part: 'bedsideTable', box: { x: 24, y: 370, width: 165, height: 180 } },
  { part: 'bed', box: { x: 195, y: 280, width: 540, height: 270 } },
];

type ShownImage = {
  key: string;
  x: number;
  y: number;
  originX: number;
  originY: number;
  displayWidth: number;
  displayHeight: number;
  interactive: boolean;
};

type LoadedSvg = { readonly key: string; readonly url: string; readonly config: unknown };
type ResizeListener = { readonly handler: (...args: unknown[]) => void; readonly context: unknown };

type Room = {
  readonly images: readonly ShownImage[];
  readonly svgs: readonly LoadedSvg[];
  readonly otherCalls: readonly string[];
  readonly texts: () => readonly string[];
  readonly rectangleTargets: () => number;
  readonly resize: (size: WindowSize) => void;
};

type Screen = { readonly open: (character: Character) => Room };

function player(gender: Gender, age: number): Character {
  return { gender, name: 'Nika', age, belt: 'white', floor: 1, kimono: 'white', pet: 'none' };
}

function recorder(path: string, calls: string[]): unknown {
  return new Proxy(() => undefined, {
    get: (_target, property) => (property === 'then' ? undefined : recorder(`${path}.${String(property)}`, calls)),
    apply: () => {
      calls.push(path);
      return recorder(`${path}()`, calls);
    },
  });
}

function recorderWith(known: object, path: string, calls: string[]): unknown {
  return new Proxy(known, {
    get: (target, property) => (property in target ? Reflect.get(target, property) : recorder(`${path}.${String(property)}`, calls)),
  });
}

// any method this test does not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

function trainingScreen(): Screen {
  const registry = new Map<string, unknown>();
  let images: ShownImage[] = [];
  let svgs: LoadedSvg[] = [];
  let otherCalls: string[] = [];
  let texts: { text: string; visible: boolean }[] = [];
  let rectangles: { interactive: boolean; visible: boolean }[] = [];
  let listeners: ResizeListener[] = [];

  const scale = {
    width: LANDSCAPE_DESKTOP.width,
    height: LANDSCAPE_DESKTOP.height,
    on: (event: string, handler: (...args: unknown[]) => void, context?: unknown) => {
      if (event === 'resize') {
        listeners.push({ handler, context });
      }
      return scale;
    },
    off: () => scale,
  };
  const events = { on: () => events, once: () => events, off: () => events };

  const addImage = (x: number, y: number, key: string): ShownImage => {
    const handle = {
      key,
      x,
      y,
      originX: 0.5,
      originY: 0.5,
      displayWidth: 0,
      displayHeight: 0,
      interactive: false,
      setOrigin: (originX?: number, originY?: number) => {
        handle.originX = originX ?? 0.5;
        handle.originY = originY ?? originX ?? 0.5;
        return self;
      },
      setPosition: (newX?: number, newY?: number) => {
        handle.x = newX ?? 0;
        handle.y = newY ?? newX ?? 0;
        return self;
      },
      setDisplaySize: (width: number, height: number) => {
        handle.displayWidth = width;
        handle.displayHeight = height;
        return self;
      },
      setInteractive: () => {
        handle.interactive = true;
        return self;
      },
    };
    const self = withFallback(handle);
    images.push(handle);
    return self;
  };

  const scene = new TrainingScene();

  return {
    open: (character) => {
      registry.set(CHARACTER_KEY, character);
      images = [];
      svgs = [];
      otherCalls = [];
      texts = [];
      rectangles = [];
      listeners = [];
      Object.assign(scene, {
        scale,
        events,
        add: recorderWith({
          image: addImage,
          rectangle: () => {
            otherCalls.push('add.rectangle');
            const rectangle = { interactive: false, visible: true };
            rectangles.push(rectangle);
            const handle: object = withFallback({
              setInteractive: () => { rectangle.interactive = true; return handle; },
              disableInteractive: () => { rectangle.interactive = false; return handle; },
              setVisible: (visible: boolean) => { rectangle.visible = visible; return handle; },
            });
            return handle;
          },
          text: (_x: number, _y: number, words: string) => {
            otherCalls.push('add.text');
            const text = { text: words, visible: true };
            texts.push(text);
            let fontSize = 16;
            const handle: object = withFallback({
              get width() { return text.text.length * fontSize * 0.6; },
              setText: (words: string) => { text.text = words; return handle; },
              setFontSize: (size: string | number) => { fontSize = Number.parseFloat(String(size)); return handle; },
              setVisible: (visible: boolean) => { text.visible = visible; return handle; },
            });
            return handle;
          },
        }, 'add', otherCalls),
        make: recorder('make', otherCalls),
        load: recorderWith(
          { svg: (key: string, url: string, config?: unknown) => svgs.push({ key, url, config }) },
          'load',
          otherCalls,
        ),
        scene: recorder('scene', otherCalls),
        input: recorder('input', otherCalls),
        cameras: recorder('cameras', []),
        registry: { get: (key: string) => registry.get(key), has: (key: string) => registry.has(key) },
      });
      scene.preload();
      scene.create();
      return {
        images,
        svgs,
        otherCalls,
        texts: () => texts.filter(({ visible }) => visible).map(({ text }) => text),
        rectangleTargets: () => rectangles.filter(({ visible, interactive }) => visible && interactive).length,
        resize: ({ width, height }) => {
          scale.width = width;
          scale.height = height;
          for (const { handler, context } of [...listeners]) {
            handler.call(context, { width, height });
          }
        },
      };
    },
  };
}

function openRoom(gender: Gender, age: number): Room {
  return trainingScreen().open(player(gender, age));
}

function pictureOf(room: Room, part: Part): Picture {
  const image = room.images[PARTS.findIndex((p) => p.part === part)];
  const svg = room.svgs.find((loaded) => loaded.key === image?.key);
  expect(svg, `the ${part} on the screen was loaded first`).toBeDefined();
  return { key: svg?.key ?? '', url: svg?.url ?? '' };
}

function wallpaper(gender: Gender, age: number): Picture {
  return pictureOf(openRoom(gender, age), 'wallpaper');
}

function bed(gender: Gender, age: number): Picture {
  return pictureOf(openRoom(gender, age), 'bed');
}

function expectOtherPicture(actual: Picture, other: Picture, label: string): void {
  expect(actual.key, `${label}: shared name`).not.toBe(other.key);
  expect(actual.url, `${label}: drawing`).not.toBe(other.url);
}

function expectedBox(part: Part, window: WindowSize): Box {
  const wallBottom = (window.height * WALL_HEIGHT) / ROOM_HEIGHT;
  if (part === 'wallpaper') {
    const cover = Math.max(window.width / ROOM_WIDTH, wallBottom / WALL_HEIGHT);
    return { x: 0, y: 0, width: ROOM_WIDTH * cover, height: WALL_HEIGHT * cover };
  }
  if (part === 'floor') {
    const cover = Math.max(window.width / ROOM_WIDTH, (window.height - wallBottom) / FLOOR_HEIGHT);
    return { x: 0, y: wallBottom, width: ROOM_WIDTH * cover, height: FLOOR_HEIGHT * cover };
  }
  const box = PARTS.find((p) => p.part === part)?.box ?? { x: 0, y: 0, width: 0, height: 0 };
  const fit = Math.min(window.width / ROOM_WIDTH, window.height / ROOM_HEIGHT);
  return {
    x: box.x * fit,
    y: (window.height * FLOOR_LINE) / ROOM_HEIGHT - box.height * fit,
    width: box.width * fit,
    height: box.height * fit,
  };
}

function expectInPlace(room: Room, window: WindowSize, label: string): void {
  expect(room.images.length, `${label}: the player in front of the ${PARTS.length} room pictures`).toBeGreaterThan(PARTS.length);
  PARTS.forEach(({ part }, index) => {
    const image = room.images[index];
    const expected = expectedBox(part, window);
    const shown: Box | undefined = image && {
      x: image.x - image.originX * image.displayWidth,
      y: image.y - image.originY * image.displayHeight,
      width: image.displayWidth,
      height: image.displayHeight,
    };
    for (const side of ['x', 'y', 'width', 'height'] as const) {
      const actual = shown?.[side] ?? Number.NaN;
      expect(
        Math.abs(actual - expected[side]),
        `${label}, ${part} in ${window.width}x${window.height}: ${side} ${actual} against ${expected[side]}`,
      ).toBeLessThanOrEqual(TOLERANCE);
    }
  });
}

function rasterSize(config: unknown, side: 'width' | 'height'): number {
  const value: unknown = typeof config === 'object' && config !== null ? Reflect.get(config, side) : undefined;
  return typeof value === 'number' ? value : 0;
}

describe('the training room of the player', () => {
  it('has other walls than the pink ones for a boy (AC1)', () => {
    expectOtherPicture(wallpaper('boy', CHILD_AGE), ROOM_WALLPAPER, 'walls of a boy');
  });

  it('keeps the same blue walls for a boy from 3 to 50, also for a grown man (AC1)', () => {
    const boysWalls = wallpaper('boy', CHILD_AGE);

    expectOtherPicture(boysWalls, ROOM_WALLPAPER, 'walls of a boy');
    for (const age of EVERY_AGE) {
      expect(wallpaper('boy', age), `walls at age ${age}`).toEqual(boysWalls);
    }
  });

  it('has the pink walls for a girl at every age, unlike for a boy (AC2)', () => {
    for (const age of EVERY_AGE) {
      const girlsWalls = wallpaper('girl', age);

      expect(girlsWalls, `walls of a girl at age ${age}`).toEqual({ key: ROOM_WALLPAPER.key, url: ROOM_WALLPAPER.url });
      expectOtherPicture(wallpaper('boy', age), girlsWalls, `walls of a boy at age ${age}`);
    }
  });

  it('turns back to pink when the player changes from a boy to a girl (AC2)', () => {
    const screen = trainingScreen();

    const boysWalls = pictureOf(screen.open(player('boy', CHILD_AGE)), 'wallpaper');
    const girlsWalls = pictureOf(screen.open(player('girl', CHILD_AGE)), 'wallpaper');

    expectOtherPicture(boysWalls, ROOM_WALLPAPER, 'walls of a boy');
    expect(girlsWalls, 'walls of a girl after a boy').toEqual({ key: ROOM_WALLPAPER.key, url: ROOM_WALLPAPER.url });
  });

  it('has an own bed for a boy, not the bed of an adult or of a girl (AC3)', () => {
    const boysBed = bed('boy', CHILD_AGE);

    expectOtherPicture(boysBed, BED, 'bed of a boy');
    expectOtherPicture(boysBed, bed('girl', CHILD_AGE), 'bed of a boy');
  });

  it('keeps the bed of a boy from 3 to 17 and ends it at 18 (AC3)', () => {
    const youngest = bed('boy', YOUNGEST_AGE);

    expectOtherPicture(youngest, bed('boy', FIRST_ADULT_AGE), 'bed at 3 against 18');
    expect(bed('boy', LAST_CHILD_AGE), 'bed at 17').toEqual(youngest);
  });

  it('has an own bed for a girl, not the bed of an adult or of a boy (AC4)', () => {
    const girlsBed = bed('girl', CHILD_AGE);

    expectOtherPicture(girlsBed, BED, 'bed of a girl');
    expectOtherPicture(girlsBed, bed('boy', CHILD_AGE), 'bed of a girl');
  });

  it('keeps the bed of a girl from 3 to 17 and ends it at 18 (AC4)', () => {
    const youngest = bed('girl', YOUNGEST_AGE);

    expectOtherPicture(youngest, bed('girl', FIRST_ADULT_AGE), 'bed at 3 against 18');
    expect(bed('girl', LAST_CHILD_AGE), 'bed at 17').toEqual(youngest);
  });

  it('has one bed for a man and a woman, not the bed of a child (AC5)', () => {
    const mansBed = bed('boy', ADULT_AGE);

    expect(bed('girl', ADULT_AGE), 'bed of a woman').toEqual(mansBed);
    expectOtherPicture(mansBed, bed('boy', CHILD_AGE), 'bed of an adult against a boy');
    expectOtherPicture(mansBed, bed('girl', CHILD_AGE), 'bed of an adult against a girl');
  });

  it('gives the bed of an adult from 18 to 50 and not yet at 17 (AC5)', () => {
    for (const gender of ['boy', 'girl'] as const) {
      const adultsBed = bed(gender, ADULT_AGE);

      expect(bed(gender, FIRST_ADULT_AGE), `${gender} at 18`).toEqual(adultsBed);
      expect(bed(gender, OLDEST_AGE), `${gender} at 50`).toEqual(adultsBed);
      expectOtherPicture(bed(gender, LAST_CHILD_AGE), adultsBed, `${gender} at 17`);
    }
  });

  it('keeps the four places and the sharp pictures, with no text and only the buttons and the doors to tap, for every kind of player (TECH-113 AC7)', () => {
    expectOtherPicture(wallpaper('boy', CHILD_AGE), ROOM_WALLPAPER, 'walls of a boy');
    for (const [gender, age] of [
      ['boy', CHILD_AGE],
      ['girl', CHILD_AGE],
      ['boy', ADULT_AGE],
      ['girl', ADULT_AGE],
    ] as const) {
      const label = `${gender} of ${age}`;
      const room = openRoom(gender, age);

      expectInPlace(room, LANDSCAPE_DESKTOP, label);
      expect(pictureOf(room, 'floor'), `${label}: floor`).toEqual({ key: ROOM_FLOOR.key, url: ROOM_FLOOR.url });
      expect(pictureOf(room, 'bedsideTable'), `${label}: bedside table`).toEqual({ key: BEDSIDE_TABLE.key, url: BEDSIDE_TABLE.url });
      PARTS.forEach(({ part, box }, index) => {
        const svg = room.svgs.find((loaded) => loaded.key === room.images[index]?.key);
        expect(rasterSize(svg?.config, 'width'), `${label}: ${part} raster width`).toBeGreaterThanOrEqual(RASTER_SCALE * box.width);
        expect(rasterSize(svg?.config, 'height'), `${label}: ${part} raster height`).toBeGreaterThanOrEqual(RASTER_SCALE * box.height);
      });
      const drawn = room.otherCalls.filter((call) => /^(add|make)\.\w+$/.test(call));
      expect(
        drawn.filter((call) => call === 'add.circle'),
        `${label}: the round buttons`,
      ).toHaveLength(BUTTONS);
      expect(
        drawn.filter((call) => !['add.circle', 'add.triangle', 'add.graphics', 'add.text', 'add.rectangle'].includes(call)),
        `${label}: unexpected text objects or shapes`,
      ).toEqual([]);
      expect(drawn.filter((call) => call === 'add.rectangle'), `${label}: four slots and one contextual-action target`).toHaveLength(5);
      expect(drawn.filter((call) => call === 'add.text'), `${label}: inventory caption and contextual-action label`).toHaveLength(2);
      expect(room.texts(), `${label}: no extra room text beside the inventory`).toEqual(['ინვენტარი · ცარიელი']);
      expect(
        room.otherCalls.filter((call) => /^(add|make)\..*\.setInteractive$/.test(call)),
        `${label}: shapes that react to a tap`,
      ).toHaveLength(BUTTONS);
      expect(room.rectangleTargets(), `${label}: four independently selectable slots`).toBe(4);
      expect(
        room.otherCalls.filter((call) => /^scene\.(start|launch|switch|run|restart)/.test(call)),
        `${label}: other screens`,
      ).toEqual([]);
      expect(
        room.images
          .filter((image) => image.interactive)
          .map(({ key }) => key)
          .sort(),
        `${label}: pictures that react to a tap`,
      ).toEqual([DOOR.key, TOILET_DOOR.key]);
    }
  });

  it('moves the blue walls and the bed of a boy to their places when the window changes (AC7)', () => {
    const room = openRoom('boy', CHILD_AGE);
    expectOtherPicture(pictureOf(room, 'wallpaper'), ROOM_WALLPAPER, 'walls of a boy');
    expectOtherPicture(pictureOf(room, 'bed'), BED, 'bed of a boy');

    for (const window of [PORTRAIT_PHONE, VERY_WIDE]) {
      room.resize(window);

      expectInPlace(room, window, 'boy after a resize');
    }
  });

  it('shows a bed of the bigger size at 3 and 50 and on both sides of 18 (TECH-110 AC1)', () => {
    for (const gender of ['boy', 'girl'] as const) {
      for (const age of EVERY_AGE) {
        const image = openRoom(gender, age).images[PARTS.findIndex((p) => p.part === 'bed')];
        const expected = expectedBox('bed', LANDSCAPE_DESKTOP);

        expect(image?.displayWidth, `bed width of a ${gender} of ${age}`).toBeCloseTo(expected.width, 6);
        expect(image?.displayHeight, `bed height of a ${gender} of ${age}`).toBeCloseTo(expected.height, 6);
      }
    }
  });

  it('loads the bed of a boy, a girl and an adult sharp for the bigger size and in its shape (TECH-110 AC4)', () => {
    const bedBox = PARTS.find((p) => p.part === 'bed')?.box;

    for (const gender of ['boy', 'girl'] as const) {
      for (const age of EVERY_AGE) {
        const room = openRoom(gender, age);
        const url = pictureOf(room, 'bed').url;
        const config = room.svgs.find((loaded) => loaded.url === url)?.config;
        const width = rasterSize(config, 'width');
        const height = rasterSize(config, 'height');

        expect(width, `bed raster width of a ${gender} of ${age}`).toBeGreaterThanOrEqual(RASTER_SCALE * (bedBox?.width ?? Number.NaN));
        expect(width / height, `bed raster shape of a ${gender} of ${age}`).toBeCloseTo(BED_SHAPE, 6);
      }
    }
  });
});

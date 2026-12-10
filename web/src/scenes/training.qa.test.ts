import { describe, expect, it, vi } from 'vitest';

import { BED, BEDSIDE_TABLE, DOOR, EMBLEM, ROOM_FLOOR, ROOM_WALLPAPER, TOILET_DOOR } from '../assets';
import { roomLayout, TRAINING_SCENE_KEY, TrainingScene } from './training';

const constructed = vi.hoisted(() => ({ configs: [] as unknown[] }));

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {
    constructor(config: unknown) {
      constructed.configs.push(config);
    }
  },
}));

const TRAINING_KEY = 'training';
const ROOM_WIDTH = 800;
const ROOM_HEIGHT = 600;
const WALL_HEIGHT = 420;
const FLOOR_HEIGHT = 180;
const FLOOR_LINE = 550;
const RASTER_SCALE = 2;
const TOLERANCE = 0.5;

type WindowSize = { readonly width: number; readonly height: number };
type LogicalBox = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
type RoomPiece = { readonly name: string; readonly asset: { readonly key: string; readonly url: string }; readonly box: LogicalBox };

const LANDSCAPE_DESKTOP: WindowSize = { width: 1280, height: 720 };
const PORTRAIT_PHONE: WindowSize = { width: 720, height: 1280 };
const FULL_HD: WindowSize = { width: 1920, height: 1080 };
const VERY_WIDE: WindowSize = { width: 3840, height: 480 };
const VERY_TALL: WindowSize = { width: 320, height: 2160 };

const ROOM_PIECES: readonly RoomPiece[] = [
  { name: 'wallpaper', asset: ROOM_WALLPAPER, box: { x: 0, y: 0, width: 800, height: 420 } },
  { name: 'floor', asset: ROOM_FLOOR, box: { x: 0, y: 420, width: 800, height: 180 } },
  { name: 'bedside table', asset: BEDSIDE_TABLE, box: { x: 24, y: 370, width: 165, height: 180 } },
  { name: 'bed', asset: BED, box: { x: 195, y: 280, width: 540, height: 270 } },
];
// the place of the emblem is checked in training-room.qa.test.ts, the places of the doors in training-door.qa.test.ts and toilet.qa.test.ts
const ROOM_KEYS: readonly string[] = [...ROOM_PIECES.map((piece) => piece.asset.key), EMBLEM.key, DOOR.key, TOILET_DOOR.key];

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
type Listener = { readonly event: string; readonly handler: (...args: unknown[]) => void; readonly context: unknown };

type FakeScene = {
  readonly scene: TrainingScene;
  readonly images: ShownImage[];
  readonly svgs: LoadedSvg[];
  readonly otherCalls: string[];
  readonly resize: (size: WindowSize) => void;
  readonly shutdown: () => void;
};

function sceneKeyOf(config: unknown): unknown {
  if (typeof config === 'object' && config !== null && 'key' in config) {
    return config.key;
  }
  return config;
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

// any method this test does not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' ? value : fallback;
}

function startScene(size: WindowSize): FakeScene {
  const resizeListeners: Listener[] = [];
  const sceneListeners: Listener[] = [];
  const images: ShownImage[] = [];
  const svgs: LoadedSvg[] = [];
  const otherCalls: string[] = [];

  const scale = {
    width: size.width,
    height: size.height,
    gameSize: { width: size.width, height: size.height },
    on: (event: string, handler: (...args: unknown[]) => void, context?: unknown) => {
      if (event === 'resize') {
        resizeListeners.push({ event, handler, context });
      }
      return scale;
    },
    off: (event: string, handler?: (...args: unknown[]) => void) => {
      for (let i = resizeListeners.length - 1; i >= 0; i -= 1) {
        if (event === 'resize' && (handler === undefined || resizeListeners[i]?.handler === handler)) {
          resizeListeners.splice(i, 1);
        }
      }
      return scale;
    },
  };
  Object.assign(scale, { addListener: scale.on, removeListener: scale.off, once: scale.on });

  const events = {
    on: (event: string, handler: (...args: unknown[]) => void, context?: unknown) => {
      sceneListeners.push({ event, handler, context });
      return events;
    },
    once: (event: string, handler: (...args: unknown[]) => void, context?: unknown) => {
      sceneListeners.push({ event, handler, context });
      return events;
    },
    off: () => events,
  };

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
  Object.assign(scene, {
    scale,
    events,
    add: new Proxy(
      { image: addImage },
      {
        get: (target, property) =>
          property in target ? Reflect.get(target, property) : recorder(`add.${String(property)}`, otherCalls),
      },
    ),
    make: recorder('make', otherCalls),
    load: new Proxy(
      {
        svg: (key: string, url: string, config?: unknown) => {
          svgs.push({ key, url, config });
        },
      },
      {
        get: (target, property) =>
          property in target ? Reflect.get(target, property) : recorder(`load.${String(property)}`, otherCalls),
      },
    ),
    scene: recorder('scene', otherCalls),
    input: recorder('input', otherCalls),
    cameras: recorder('cameras', []),
    registry: { get: () => undefined, has: () => false },
  });

  return {
    scene,
    images,
    svgs,
    otherCalls,
    resize: ({ width, height }) => {
      const previous = { width: scale.width, height: scale.height };
      scale.width = width;
      scale.height = height;
      scale.gameSize = { width, height };
      for (const listener of [...resizeListeners]) {
        listener.handler.call(listener.context, { width, height }, { width, height }, { width, height }, previous.width, previous.height);
      }
    },
    shutdown: () => {
      for (const listener of sceneListeners.filter((l) => l.event === 'shutdown')) {
        listener.handler.call(listener.context);
      }
    },
  };
}

function runLifecycle(fake: FakeScene): void {
  for (const step of ['preload', 'create']) {
    const method: unknown = Reflect.get(fake.scene, step);
    expect(typeof method, `TrainingScene.${step} exists`).toBe('function');
    if (typeof method === 'function') {
      method.call(fake.scene);
    }
  }
}

function expectedBox(piece: RoomPiece, window: WindowSize): LogicalBox {
  const wallBottom = (window.height * WALL_HEIGHT) / ROOM_HEIGHT;
  if (piece.asset === ROOM_WALLPAPER) {
    const cover = Math.max(window.width / ROOM_WIDTH, wallBottom / WALL_HEIGHT);
    return { x: 0, y: 0, width: ROOM_WIDTH * cover, height: WALL_HEIGHT * cover };
  }
  if (piece.asset === ROOM_FLOOR) {
    const cover = Math.max(window.width / ROOM_WIDTH, (window.height - wallBottom) / FLOOR_HEIGHT);
    return { x: 0, y: wallBottom, width: ROOM_WIDTH * cover, height: FLOOR_HEIGHT * cover };
  }
  const fit = Math.min(window.width / ROOM_WIDTH, window.height / ROOM_HEIGHT);
  const floorLine = (window.height * FLOOR_LINE) / ROOM_HEIGHT;
  return {
    x: piece.box.x * fit,
    y: floorLine - piece.box.height * fit,
    width: piece.box.width * fit,
    height: piece.box.height * fit,
  };
}

function shownBox(image: ShownImage): LogicalBox {
  return {
    x: image.x - image.originX * image.displayWidth,
    y: image.y - image.originY * image.displayHeight,
    width: image.displayWidth,
    height: image.displayHeight,
  };
}

function expectRoomShownFor(fake: FakeScene, window: WindowSize): void {
  expect(
    fake.images.map((image) => image.key).sort(),
    'room pictures',
  ).toEqual([...ROOM_KEYS].sort());
  const pieceKeys = ROOM_PIECES.map(({ asset }) => asset.key);
  expect(
    fake.images.map((image) => image.key).filter((key) => pieceKeys.includes(key)),
    'room pieces in the order they are added',
  ).toEqual(pieceKeys);
  ROOM_PIECES.forEach((piece) => {
    const image = fake.images.find(({ key }) => key === piece.asset.key);
    const shown = image === undefined ? undefined : shownBox(image);
    const expected = expectedBox(piece, window);
    const label = `${piece.name} in ${window.width}x${window.height}`;
    for (const side of ['x', 'y', 'width', 'height'] as const) {
      const actual = shown?.[side] ?? Number.NaN;
      expect(Math.abs(actual - expected[side]), `${label}: ${side} ${actual} against ${expected[side]}`).toBeLessThanOrEqual(TOLERANCE);
    }
  });
}

describe('TrainingScene', () => {
  it('is the screen named training, shows the room pictures, and adds no text, no button and no way to another screen (AC7)', () => {
    constructed.configs.length = 0;
    const fake = startScene(LANDSCAPE_DESKTOP);

    runLifecycle(fake);

    expect(TRAINING_SCENE_KEY).toBe(TRAINING_KEY);
    expect(constructed.configs.map(sceneKeyOf), 'scene key given to Phaser').toEqual([TRAINING_KEY]);
    expect(fake.images, 'room pictures on the screen').toHaveLength(ROOM_KEYS.length);
    expect(
      fake.otherCalls.filter((call) => /^(add|make)\.(text|bitmapText|dom)/.test(call)),
      'text added to the screen',
    ).toEqual([]);
    expect(
      fake.otherCalls.filter((call) => /^scene\.(start|launch|switch|run|restart)/.test(call)),
      'other screens opened',
    ).toEqual([]);
    expect(
      fake.images.filter((image) => image.interactive),
      'pictures that react to a tap',
    ).toEqual([]);
  });

  it('loads the wallpaper, floor, bedside table, bed and emblem SVGs rasterised at least twice their room size (AC6)', () => {
    const fake = startScene(LANDSCAPE_DESKTOP);

    runLifecycle(fake);

    const emblem = { name: 'emblem', asset: EMBLEM, box: roomLayout(ROOM_WIDTH, ROOM_HEIGHT).emblem };
    for (const piece of [...ROOM_PIECES, emblem]) {
      const loads = fake.svgs.filter((svg) => svg.key === piece.asset.key && svg.url === piece.asset.url);
      expect(loads, `${piece.name} SVG loaded once under its shared name`).toHaveLength(1);
      const config: unknown = loads[0]?.config;
      const raster = typeof config === 'object' && config !== null ? config : {};
      const rasterScale = numberOr(Reflect.get(raster, 'scale'), 1);
      const width = numberOr(Reflect.get(raster, 'width'), 0) || rasterScale * piece.box.width;
      const height = numberOr(Reflect.get(raster, 'height'), 0) || rasterScale * piece.box.height;
      expect(width, `${piece.name} raster width`).toBeGreaterThanOrEqual(RASTER_SCALE * piece.box.width);
      expect(height, `${piece.name} raster height`).toBeGreaterThanOrEqual(RASTER_SCALE * piece.box.height);
    }
  });

  it('places the wallpaper, floor, bedside table and bed back to front over the whole window, with no white stripe (AC8)', () => {
    const fake = startScene(LANDSCAPE_DESKTOP);

    runLifecycle(fake);

    expectRoomShownFor(fake, LANDSCAPE_DESKTOP);
  });

  it('moves the room pictures to cover the new window when the window turns from landscape to portrait (AC12)', () => {
    const fake = startScene(LANDSCAPE_DESKTOP);
    runLifecycle(fake);

    fake.resize(PORTRAIT_PHONE);

    expectRoomShownFor(fake, PORTRAIT_PHONE);
  });

  it('follows each of several resizes in a row to very wide, very tall and back to landscape (AC12)', () => {
    const fake = startScene(LANDSCAPE_DESKTOP);
    runLifecycle(fake);

    for (const window of [VERY_WIDE, VERY_TALL, FULL_HD]) {
      fake.resize(window);

      expectRoomShownFor(fake, window);
    }
  });

  it('shows only the room pictures over the whole window, with no text, no button and no way to another screen (AC13)', () => {
    const fake = startScene(FULL_HD);

    runLifecycle(fake);

    expectRoomShownFor(fake, FULL_HD);
    expect(
      fake.otherCalls.filter((call) => /^(add|make)\.(text|bitmapText|dom)/.test(call)),
      'text added to the screen',
    ).toEqual([]);
    expect(
      fake.otherCalls.filter((call) => /^scene\.(start|launch|switch|run|restart)/.test(call)),
      'other screens opened',
    ).toEqual([]);
    expect(
      fake.images.filter((image) => image.interactive),
      'pictures that react to a tap',
    ).toEqual([]);
  });

  it('stops following the window size once the screen shuts down (AC5)', () => {
    const fake = startScene(LANDSCAPE_DESKTOP);
    runLifecycle(fake);
    expect(fake.images, 'room pictures on the screen').toHaveLength(ROOM_KEYS.length);
    const before = fake.images.map(shownBox);

    fake.shutdown();
    fake.resize(PORTRAIT_PHONE);

    expect(fake.images.map(shownBox), 'room pictures after a resize past shutdown').toEqual(before);
  });
});

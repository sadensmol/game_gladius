import { describe, expect, it, vi } from 'vitest';
import { nativeHud } from '../qa/school98/native-hud';

import {
  BED,
  BEDSIDE_TABLE,
  DOOR,
  EMBLEM,
  HALL_WALLPAPER,
  KITCHEN_CHAIRS,
  KITCHEN_FLOOR,
  KITCHEN_FURNITURE,
  KITCHEN_TABLE,
  KITCHEN_WALLPAPER,
  PET_CAT_SITTING,
  ROOM_FLOOR,
  ROOM_WALLPAPER,
  ROOM_WALLPAPER_BLUE,
  SOFA,
  TOILET_DOOR,
} from '../assets';
import type { Character } from '../character';
import { type ButtonName, buttonLayout, type RoomName, TrainingScene } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const CHARACTER_KEY = 'character';
const CHARACTER_SETUP_KEY = 'character-setup';
const ROOM_WIDTH = 800;
const ROOM_HEIGHT = 600;
const FLOOR_TOP = 420;
const FURNITURE_FLOOR_LINE = 550;
const PERSON_FLOOR_LINE = 580;
const FURNITURE_WIDTH = 460;
const FURNITURE_HEIGHT = 310;
const RASTER_SCALE = 2;
// the door ends at 160, and the character starts 10 right of it
const BESIDE_DOOR = 170;
// in the 400x400 frame of a person the drawing is 240 wide
const DRAWN_WIDTH_SHARE = 240 / 400;
const TOLERANCE = 0.5;
const FRAME_MS = 16;
const FINGER = { id: 1, pointerId: 11 };

// longer than the walk of a child, which is slow, through the widest window, in frames that keep the test fast
const LONG_WALK_MS = 40_000;
const LONG_FRAME_MS = 50;
const JUMP_MS = 2_000;

const CHILD_AGE = 3;
const ADULT_AGE = 30;

type WindowSize = { readonly width: number; readonly height: number };
type Box = { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
type Picture = { readonly key: string; readonly url: string };
type Texture = { readonly url: string; readonly width: number; readonly height: number };
type Handler = (...args: unknown[]) => void;
type Listener = { readonly event: string; readonly handler: Handler; readonly context: unknown };

type Shown = {
  readonly kind: 'image' | 'circle' | 'triangle' | 'graphics';
  readonly key: string;
  x: number;
  y: number;
  originX: number;
  originY: number;
  displayWidth: number;
  displayHeight: number;
  depth: number;
  tint: number | undefined;
  visible: boolean;
  interactive: boolean;
  readonly listeners: Listener[];
};

type Game = {
  // what the player sees, back to front
  readonly shown: () => readonly Shown[];
  // other screens opened
  readonly starts: readonly string[];
  readonly textureOf: (shown: Shown) => Texture | undefined;
  readonly pictures: (picture: Picture) => readonly Shown[];
  readonly person: () => readonly Shown[];
  readonly window: () => WindowSize;
  readonly run: (ms: number, frameMs?: number) => void;
  readonly hold: (name: ButtonName | 'settings', ms: number, frameMs?: number) => void;
  readonly resize: (size: WindowSize) => void;
};

const IPAD_LANDSCAPE: WindowSize = { width: 1180, height: 820 };
const IPAD_PORTRAIT: WindowSize = { width: 820, height: 1180 };
const FOUR_TO_THREE: WindowSize = { width: 1024, height: 768 };
const VERY_WIDE: WindowSize = { width: 3840, height: 480 };
const VERY_TALL: WindowSize = { width: 320, height: 2160 };
const NO_SIZE: WindowSize = { width: 0, height: 0 };
const EVERY_WINDOW = [IPAD_LANDSCAPE, IPAD_PORTRAIT, FOUR_TO_THREE, VERY_WIDE, VERY_TALL];

// the red proof runs this file on a tree that has no chairs in the kitchen yet, so a picture of it can be missing there
const ROOM_URLS: ReadonlySet<string | undefined> = new Set(
  [
    ROOM_WALLPAPER,
    ROOM_FLOOR,
    BEDSIDE_TABLE,
    BED,
    EMBLEM,
    DOOR,
    TOILET_DOOR,
    KITCHEN_WALLPAPER,
    KITCHEN_FLOOR,
    KITCHEN_FURNITURE,
    KITCHEN_TABLE,
    KITCHEN_CHAIRS,
  ].map((picture: Picture | undefined) => picture?.url),
);

function player(age: number = ADULT_AGE): Character {
  return { gender: 'girl', name: 'Nika', age, belt: 'white', floor: 1, kimono: 'white', pet: 'cat', petName: 'Мурка' };
}

// any method this test does not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

// a picture or a shape as in Phaser: its origin is the middle, and a scale multiplies its own size
function gameObject(shown: Shown): object {
  const { displayWidth: ownWidth, displayHeight: ownHeight } = shown;
  const set = (changes: Partial<Shown>): object => Object.assign(shown, changes) && self;
  const self: object = withFallback(
    Object.assign(shown, {
      setOrigin: (originX = 0.5, originY = originX) => set({ originX, originY }),
      setPosition: (x = 0, y = x) => set({ x, y }),
      setDisplaySize: (displayWidth: number, displayHeight: number) => set({ displayWidth, displayHeight }),
      setScale: (x: number, y = x) => set({ displayWidth: x * ownWidth, displayHeight: y * ownHeight }),
      setDepth: (depth: number) => set({ depth }),
      setTint: (tint: number) => set({ tint }),
      setVisible: (visible: boolean) => set({ visible }),
      setInteractive: () => set({ interactive: true }),
      on: (event: string, handler: Handler, context?: unknown) => shown.listeners.push({ event, handler, context }) && self,
    }),
  );
  return self;
}

function openGame(character: Character, size: WindowSize, room: RoomName = 'kitchen'): Game {
  const scene = new TrainingScene();
  const textures = new Map<string, Texture>();
  const starts: string[] = [];
  const objects: Shown[] = [];
  const resizeListeners: Listener[] = [];
  let now = 1_000;

  const draw = (kind: Shown['kind'], x: number, y: number, diameter: number, key = ''): object => {
    const shown: Shown = {
      kind,
      key,
      x,
      y,
      originX: 0.5,
      originY: 0.5,
      displayWidth: diameter,
      displayHeight: diameter,
      depth: 0,
      tint: undefined,
      visible: true,
      interactive: false,
      listeners: [],
    };
    objects.push(shown);
    return gameObject(shown);
  };
  const scale = withFallback({
    width: size.width,
    height: size.height,
    on: (event: string, handler: Handler, context?: unknown) => event === 'resize' && resizeListeners.push({ event, handler, context }),
  });
  Object.assign(scene, {
    scale,
    events: withFallback({}),
    add: withFallback({
      image: (x: number, y: number, key: string) => draw('image', x, y, 0, key),
      circle: (x = 0, y = 0, radius = 128) => draw('circle', x, y, 2 * radius),
      triangle: (x = 0, y = 0) => draw('triangle', x, y, 1),
      graphics: () => draw('graphics', 0, 0, 1),
    }),
    load: withFallback({
      // Phaser never loads a key twice
      svg: (key: string, url: string, raster?: { readonly width?: number; readonly height?: number }) =>
        textures.set(key, textures.get(key) ?? { url, width: raster?.width ?? 0, height: raster?.height ?? 0 }),
    }),
    input: withFallback({}),
    scene: withFallback({ start: (key: string) => starts.push(key), launch: (key: string) => starts.push(key) }),
    registry: { get: (key: string) => (key === CHARACTER_KEY ? character : undefined), has: (key: string) => key === CHARACTER_KEY },
  });
  const hud = nativeHud(scene);
  Object.assign(scene, { scene: hud.plugin });
  scene.preload();
  scene.create({ room });

  const visible = (): readonly Shown[] => objects.filter((shown) => shown.visible).sort((a, b) => a.depth - b.depth);
  const run = (ms: number, frameMs = FRAME_MS): void => {
    for (let passed = 0; passed < ms; passed += frameMs) {
      now += frameMs;
      scene.update(now, frameMs);
      hud.update();
    }
  };
  const fire = (target: Shown | undefined, event: 'pointerdown' | 'pointerup' | 'pointerout'): void => {
    for (const { handler, context } of target?.listeners.filter((listener) => listener.event === event) ?? []) {
      handler.call(context, FINGER, 0, 0, { stopPropagation: () => undefined });
    }
  };

  return {
    shown: visible,
    starts,
    textureOf: ({ key }) => textures.get(key),
    pictures: ({ url }) => visible().filter(({ kind, key }) => kind === 'image' && url !== '' && textures.get(key)?.url === url),
    person: () => visible().filter(({ kind, key }) => kind === 'image' && !ROOM_URLS.has(textures.get(key)?.url ?? '')),
    window: () => ({ width: scale.width, height: scale.height }),
    run,
    hold: (name, ms, frameMs = FRAME_MS) => {
      const { x, y } = buttonLayout(scale.width, scale.height)[name];
      const button = visible()
        .filter((shown) => shown.interactive && Math.hypot(x - shown.x, y - shown.y) <= shown.displayWidth / 2)
        .at(-1);
      expect(button, `a button "${name}" to tap`).toBeDefined();
      fire(button, 'pointerdown');
      run(ms, frameMs);
      fire(button, 'pointerup');
      fire(button, 'pointerout');
    },
    resize: ({ width, height }) => {
      Object.assign(scale, { width, height });
      for (const { handler, context } of resizeListeners) {
        handler.call(context, { width, height });
      }
    },
  };
}

function boxOf({ x, y, originX, originY, displayWidth, displayHeight }: Shown): Box {
  return { left: x - originX * displayWidth, top: y - originY * displayHeight, width: displayWidth, height: displayHeight };
}

// the left and right edge of the drawing and the line it stands on
function personOf(game: Game): { readonly left: number; readonly right: number; readonly feet: number } {
  const [body] = game.person();
  expect(body, 'the character in the kitchen').toBeDefined();
  if (body === undefined) {
    throw new Error('no character in the kitchen');
  }
  const { left, top, width, height } = boxOf(body);
  const side = (width * (1 - DRAWN_WIDTH_SHARE)) / 2;
  return { left: left + side, right: left + width - side, feet: top + height };
}

function scaleOf({ width, height }: WindowSize): number {
  return Math.min(width / ROOM_WIDTH, height / ROOM_HEIGHT);
}

function expectNear(actual: number, expected: number, label: string): void {
  expect(Math.abs(actual - expected), `${label}: ${actual} against ${expected}`).toBeLessThanOrEqual(TOLERANCE);
}

function only(game: Game, picture: Picture, label: string): Shown {
  const found = game.pictures(picture);
  const [shown] = found;
  expect(found, `${label}: one picture`).toHaveLength(1);
  if (shown === undefined) {
    throw new Error(`${label}: no picture`);
  }
  return shown;
}

function expectKitchenInPlace(game: Game): void {
  const { width, height } = game.window();
  const where = `${width}x${height}`;
  const wallpaperPicture = only(game, KITCHEN_WALLPAPER, `yellow wallpaper in ${where}`);
  const floorPicture = only(game, KITCHEN_FLOOR, `tiled floor in ${where}`);
  const furniturePicture = only(game, KITCHEN_FURNITURE, `furniture in ${where}`);
  const wallpaper = boxOf(wallpaperPicture);
  const floor = boxOf(floorPicture);
  const furniture = boxOf(furniturePicture);
  const floorTop = (height * FLOOR_TOP) / ROOM_HEIGHT;

  expectNear(wallpaper.left, 0, `${where}: left edge of the wallpaper`);
  expectNear(wallpaper.top, 0, `${where}: top of the wallpaper`);
  expect(wallpaper.width, `${where}: the wallpaper up to the right edge`).toBeGreaterThanOrEqual(width - TOLERANCE);
  expect(wallpaper.height, `${where}: the wallpaper down to the floor`).toBeGreaterThanOrEqual(floorTop - TOLERANCE);
  expect(wallpaper.width / wallpaper.height, `${where}: shape of the wallpaper`).toBeCloseTo(800 / 420, 3);
  expectNear(floor.left, 0, `${where}: left edge of the floor`);
  expectNear(floor.top, floorTop, `${where}: top of the floor`);
  expect(floor.width, `${where}: the floor up to the right edge`).toBeGreaterThanOrEqual(width - TOLERANCE);
  expect(floor.top + floor.height, `${where}: the floor down to the bottom`).toBeGreaterThanOrEqual(height - TOLERANCE);
  expect(floor.width / floor.height, `${where}: shape of the floor`).toBeCloseTo(800 / 180, 3);

  const scale = scaleOf({ width, height });
  expectNear(furniture.width, FURNITURE_WIDTH * scale, `${where}: width of the furniture`);
  expectNear(furniture.height, FURNITURE_HEIGHT * scale, `${where}: height of the furniture`);
  expectNear(furniture.left + furniture.width / 2, width / 2, `${where}: the furniture in the middle`);
  expectNear(furniture.top + furniture.height, floorTop + (FURNITURE_FLOOR_LINE - FLOOR_TOP) * scale, `${where}: from the wall to the bottom of the furniture`);
  expect(furniture.top, `${where}: top of the furniture`).toBeGreaterThanOrEqual(0);

  const order = game.shown();
  const layers = [...[wallpaperPicture, floorPicture, furniturePicture].map((shown) => order.indexOf(shown)), Math.min(...game.person().map((shown) => order.indexOf(shown)))];
  expect(layers, `${where}: wallpaper, floor, furniture and character back to front`).toEqual([...layers].sort((a, b) => a - b));
}

function lookOf(game: Game): unknown[] {
  return game.person().map((shown) => ({ url: game.textureOf(shown)?.url, tint: shown.tint, width: shown.displayWidth, height: shown.displayHeight }));
}

describe('the kitchen', () => {
  it('has yellow wallpaper, a tiled floor and furniture over the whole window, and nothing of another room (TECH-120 AC4)', () => {
    const game = openGame(player(), IPAD_LANDSCAPE);

    expectKitchenInPlace(game);
    for (const picture of [ROOM_WALLPAPER, ROOM_WALLPAPER_BLUE, ROOM_FLOOR, BEDSIDE_TABLE, BED, EMBLEM, HALL_WALLPAPER, SOFA, PET_CAT_SITTING]) {
      expect(game.pictures(picture), `${picture.key} of another room`).toEqual([]);
    }
    const texture = game.textureOf(only(game, KITCHEN_FURNITURE, 'furniture'));
    expect(texture?.width, 'width of the loaded furniture').toBeGreaterThanOrEqual(RASTER_SCALE * FURNITURE_WIDTH);
    expect(texture?.height, 'height of the loaded furniture').toBeGreaterThanOrEqual(RASTER_SCALE * FURNITURE_HEIGHT);
  });

  it('covers the window with no white stripe and keeps the furniture whole in every window shape and after each of several resizes (TECH-120 AC4)', () => {
    for (const size of EVERY_WINDOW) {
      expectKitchenInPlace(openGame(player(), size));
    }
    const game = openGame(player(), NO_SIZE);
    for (const size of [IPAD_LANDSCAPE, IPAD_PORTRAIT, VERY_WIDE, VERY_TALL]) {
      game.resize(size);

      expectKitchenInPlace(game);
    }
  });

  it('has the character with the look of the room, which walks, jumps and opens the settings (TECH-120 AC6)', () => {
    const game = openGame(player(), IPAD_LANDSCAPE);
    only(game, KITCHEN_WALLPAPER, 'yellow wallpaper');
    expect(lookOf(game), 'look of the character').toEqual(lookOf(openGame(player(), IPAD_LANDSCAPE, 'bedroom')));
    const start = personOf(game);
    expectNear(start.left, BESIDE_DOOR * scaleOf(IPAD_LANDSCAPE), 'left edge of the character at the start');

    game.hold('up', 160);
    expect(personOf(game).feet, 'in the air').toBeLessThan(start.feet - 1);
    game.run(JUMP_MS);
    expect(personOf(game), 'after the jump').toEqual(start);
    game.hold('right', 500);
    expect(personOf(game).left, 'on the way to the right').toBeGreaterThan(start.left + 1);

    expect(game.starts, 'screens opened before the tap').toEqual([]);
    game.hold('settings', FRAME_MS);
    expect(game.starts, 'screens opened').toEqual([CHARACTER_SETUP_KEY]);
  });

  it('keeps a child and a grown-up in the window from edge to edge, in every window shape (TECH-120 AC6)', () => {
    for (const size of EVERY_WINDOW) {
      for (const age of [CHILD_AGE, ADULT_AGE]) {
        const label = `age ${age} in ${size.width}x${size.height}`;
        const game = openGame(player(age), size);
        only(game, KITCHEN_WALLPAPER, `${label}: yellow wallpaper`);

        game.hold('left', LONG_WALK_MS, LONG_FRAME_MS);
        game.run(FRAME_MS);
        expectNear(personOf(game).left, 0, `${label}: left edge of the character`);
        game.hold('right', LONG_WALK_MS, LONG_FRAME_MS);
        game.run(FRAME_MS);
        expectNear(personOf(game).right, size.width, `${label}: right edge of the character`);
        expectNear(personOf(game).feet, (size.height * PERSON_FLOOR_LINE) / ROOM_HEIGHT, `${label}: feet of the character`);
      }
    }
  });
});

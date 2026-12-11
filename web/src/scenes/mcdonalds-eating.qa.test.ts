import { describe, expect, it, vi } from 'vitest';

import { DISH_APPLE_PIE, DISH_BURGER, DISH_COLA, DISH_FRIES, DISH_ICE_CREAM, DISH_NUGGETS, MCDONALDS_TABLE } from '../assets';
import type { Character } from '../character';
import { GAME_CLOCK_KEY, GameClock } from '../game-clock';
import { DISHES, type Dish } from '../mcdonalds-order';
import { clockStripHeight } from './clock-place';
import { menuLayout } from './mcdonalds-menu';
import { type Box, type ButtonName, buttonLayout, handPlace, TrainingScene } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const CHARACTER_KEY = 'character';
const ROOM_WIDTH = 800;
const ROOM_HEIGHT = 600;
// in the 205x170 picture of the table
const TABLE_HEIGHT = 170;
const TRAY_TOP = 44;
const TRAY_BOTTOM = 52;
// in the 800x600 room, as on the sign of a metro station
const SIGN_FONT_SIZE = 22;
const TOLERANCE = 0.5;

const FRAME_MS = 10;
const STEP_MS = 20;
const MAX_STEPS = 400;
const COOKING_MS = 10_000;

// in the default language
const COOKING_WORDS = 'შეკვეთა მზადდება';
const ENJOY_WORDS = 'გემრიელად მიირთვით!';

type RoomData = NonNullable<Parameters<TrainingScene['create']>[0]>;
type HandName = Parameters<typeof handPlace>[0];
type WindowSize = { readonly width: number; readonly height: number };
type Point = { readonly x: number; readonly y: number };
type Picture = { readonly key: string; readonly url: string };
type Texture = { readonly url: string; readonly width: number; readonly height: number };
type Handler = (...args: unknown[]) => void;

type Shown = {
  readonly kind: 'image' | 'circle' | 'rectangle' | 'other' | 'text';
  key: string;
  text: string;
  fontSize: number;
  x: number;
  y: number;
  originX: number;
  originY: number;
  displayWidth: number;
  displayHeight: number;
  depth: number;
  visible: boolean;
  interactive: boolean;
  readonly listeners: { readonly event: string; readonly handler: Handler }[];
};

type Game = {
  // back to front
  readonly shown: () => readonly Shown[];
  readonly pictures: (picture: Picture) => readonly Shown[];
  readonly window: () => WindowSize;
  readonly run: (ms: number) => void;
  readonly tap: (place: Point) => void;
  readonly hold: (name: ButtonName) => void;
  readonly resize: (size: WindowSize) => void;
};

const IPAD_LANDSCAPE: WindowSize = { width: 1180, height: 820 };
const OTHER_WINDOWS: readonly WindowSize[] = [
  { width: 820, height: 1180 },
  { width: 844, height: 390 },
  { width: 3840, height: 480 },
  { width: 320, height: 2160 },
];

const PLAYER: Character = { gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 3, kimono: 'white', pet: 'none' };

const DISH_PICTURES: Readonly<Record<Dish, Picture>> = {
  burger: DISH_BURGER,
  fries: DISH_FRIES,
  nuggets: DISH_NUGGETS,
  cola: DISH_COLA,
  iceCream: DISH_ICE_CREAM,
  applePie: DISH_APPLE_PIE,
};

// any method this test does not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

// about the size of the words: a fake screen has no font
function wordsSize(text: string, fontSize: number): Pick<Shown, 'text' | 'fontSize' | 'displayWidth' | 'displayHeight'> {
  return { text, fontSize, displayWidth: 0.6 * fontSize * text.length, displayHeight: 1.2 * fontSize };
}

function gameObject(shown: Shown): object {
  let { displayWidth: ownWidth, displayHeight: ownHeight } = shown;
  const set = (changes: Partial<Shown>): object => Object.assign(shown, changes) && self;
  Object.defineProperty(shown, 'width', { get: () => shown.displayWidth });
  const self: object = withFallback(
    Object.assign(shown, {
      setOrigin: (originX = 0.5, originY = originX) => set({ originX, originY }),
      setPosition: (x = 0, y = x) => set({ x, y }),
      setX: (x: number) => set({ x }),
      setY: (y: number) => set({ y }),
      setDisplaySize: (displayWidth: number, displayHeight: number) => set({ displayWidth, displayHeight }),
      setSize: (displayWidth: number, displayHeight: number) => {
        ownWidth = displayWidth;
        ownHeight = displayHeight;
        return set({ displayWidth, displayHeight });
      },
      setScale: (x: number, y = x) => set({ displayWidth: x * ownWidth, displayHeight: y * ownHeight }),
      setDepth: (depth: number) => set({ depth }),
      setVisible: (visible: boolean) => set({ visible }),
      setInteractive: () => set({ interactive: true }),
      setText: (text: string | number) => set(wordsSize(String(text), shown.fontSize)),
      setFontSize: (size: string | number) => set(wordsSize(shown.text, Number.parseFloat(String(size)))),
      destroy: () => set({ visible: false }),
      on: (event: string, handler: Handler) => shown.listeners.push({ event, handler }) && self,
    }),
  );
  return self;
}

// the room of McDonald's as Phaser runs it
function openRestaurant(): Game {
  const scene = new TrainingScene();
  const textures = new Map<string, Texture>();
  const objects: Shown[] = [];
  const resizeListeners: Handler[] = [];
  let passedMs = 0;

  const draw = (kind: Shown['kind'], own: Partial<Shown>): object => {
    const origin = kind === 'text' ? 0 : 0.5;
    const shown: Shown = {
      kind,
      key: '',
      text: '',
      fontSize: 16,
      x: 0,
      y: 0,
      originX: origin,
      originY: origin,
      displayWidth: 1,
      displayHeight: 1,
      depth: 0,
      visible: true,
      interactive: false,
      listeners: [],
      ...own,
    };
    objects.push(shown);
    return gameObject(shown);
  };
  const scale = withFallback({
    ...IPAD_LANDSCAPE,
    on: (event: string, handler: Handler) => event === 'resize' && resizeListeners.push(handler),
  });
  const registry = new Map<string, unknown>([
    [CHARACTER_KEY, PLAYER],
    [GAME_CLOCK_KEY, new GameClock()],
  ]);
  Object.assign(scene, {
    scale,
    events: withFallback({}),
    add: withFallback({
      image: (x: number, y: number, key: string) => draw('image', { x, y, key }),
      circle: (x = 0, y = 0, radius = 128) => draw('circle', { x, y, displayWidth: 2 * radius, displayHeight: 2 * radius }),
      rectangle: (x = 0, y = 0, width = 128, height = 128) => draw('rectangle', { x, y, displayWidth: width, displayHeight: height }),
      triangle: () => draw('other', {}),
      graphics: () => draw('other', {}),
      text: (x: number, y: number, text: string | number, style?: { readonly fontSize?: string | number }) =>
        draw('text', { x, y, ...wordsSize(String(text), Number.parseFloat(String(style?.fontSize ?? 16))) }),
    }),
    load: withFallback({
      svg: (key: string, url: string) => textures.set(key, { url, width: 1, height: 1 }),
    }),
    input: withFallback({}),
    scene: withFallback({}),
    registry: { get: (key: string) => registry.get(key), has: (key: string) => registry.has(key) },
  });
  scene.preload();
  scene.create({ room: 'mcdonalds', from: 'clubStreet' } satisfies RoomData);

  const visible = (): readonly Shown[] => objects.filter((shown) => shown.visible).sort((a, b) => a.depth - b.depth);
  const run = (ms: number): void => {
    for (let passed = 0; passed < ms; passed += FRAME_MS) {
      passedMs += FRAME_MS;
      scene.update(passedMs, FRAME_MS);
    }
  };
  // only the object in front takes a touch
  const touched = (place: Point): Shown | undefined =>
    visible()
      .filter((shown) => shown.interactive && isInside(place, boxOf(shown)))
      .at(-1);
  const fire = (target: Shown | undefined, event: string): void => {
    for (const { handler } of target?.listeners.filter((own) => own.event === event) ?? []) {
      handler({ id: 1 });
    }
  };

  return {
    shown: visible,
    pictures: ({ url }) => visible().filter(({ kind, key }) => kind === 'image' && textures.get(key)?.url === url),
    window: () => ({ width: scale.width, height: scale.height }),
    run,
    tap: (place) => fire(touched(place), 'pointerdown'),
    hold: (name) => {
      const button = touched(buttonLayout(scale.width, scale.height)[name]);
      expect(button, `a button "${name}" to tap`).toBeDefined();
      fire(button, 'pointerdown');
      run(STEP_MS);
      fire(button, 'pointerup');
    },
    resize: (size) => {
      Object.assign(scale, size);
      for (const handler of resizeListeners) {
        handler({ ...size });
      }
    },
  };
}

function boxOf({ x, y, originX, originY, displayWidth, displayHeight }: Shown): Box {
  return { x: x - originX * displayWidth, y: y - originY * displayHeight, width: displayWidth, height: displayHeight };
}

function middleOf({ x, y, width, height }: Box): Point {
  return { x: x + width / 2, y: y + height / 2 };
}

function isInside({ x, y }: Point, box: Box): boolean {
  return x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;
}

function scaleOf({ width, height }: WindowSize): number {
  return Math.min(width / ROOM_WIDTH, height / ROOM_HEIGHT);
}

function isHandShown(game: Game, part: HandName): boolean {
  const { width, height } = game.window();
  const { x, y } = handPlace(part, width, height);
  return game.shown().some((shown) => shown.kind === 'circle' && shown.interactive && Math.hypot(shown.x - x, shown.y - y) <= TOLERANCE);
}

function walkToHand(game: Game, part: HandName): void {
  for (let step = 0; step < MAX_STEPS && !isHandShown(game, part); step += 1) {
    game.hold('right');
  }
  expect(isHandShown(game, part), `the hand on "${part}"`).toBe(true);
}

// the character at the counter, after the order button
function ordered(dishes: readonly Dish[]): Game {
  const game = openRestaurant();
  walkToHand(game, 'counter');
  const { width, height } = game.window();
  game.tap(handPlace('counter', width, height));
  game.run(FRAME_MS);
  const menu = menuLayout(width, height);
  for (const dish of dishes) {
    game.tap(middleOf(menu.dishes[dish]));
    game.run(FRAME_MS);
  }
  game.tap(middleOf(menu.order));
  game.run(FRAME_MS);
  return game;
}

function onlyPicture(game: Game, picture: Picture): Shown {
  const found = game.pictures(picture);
  expect(found, `${picture.key}: pictures`).toHaveLength(1);
  return found[0] ?? expect.fail(`no picture ${picture.key}`);
}

function expectFoodOnTray(game: Game): void {
  const { width, height } = game.window();
  const label = `${width}x${height}`;
  const table = onlyPicture(game, MCDONALDS_TABLE);
  const tableBox = boxOf(table);
  const trayAt = (y: number): number => tableBox.y + (y / TABLE_HEIGHT) * tableBox.height;
  const plates = DISHES.map((dish) => ({ dish, shown: onlyPicture(game, DISH_PICTURES[dish]) }));
  const places = new Set<number>();
  for (const { dish, shown } of plates) {
    const box = boxOf(shown);
    const what = `"${dish}" in ${label}`;
    expect(box.x, `${what}: left edge against the table`).toBeGreaterThanOrEqual(tableBox.x - TOLERANCE);
    expect(box.x + box.width, `${what}: right edge against the table`).toBeLessThanOrEqual(tableBox.x + tableBox.width + TOLERANCE);
    expect(box.y, `${what}: top against the table`).toBeGreaterThanOrEqual(tableBox.y - TOLERANCE);
    expect(box.y + box.height, `${what}: bottom, not over the tray`).toBeGreaterThanOrEqual(trayAt(TRAY_TOP) - TOLERANCE);
    expect(box.y + box.height, `${what}: bottom, not under the tray`).toBeLessThanOrEqual(trayAt(TRAY_BOTTOM) + TOLERANCE);
    expect(game.shown().indexOf(shown), `${what}: in front of the table`).toBeGreaterThan(game.shown().indexOf(table));
    places.add(Math.round(middleOf(box).x));
  }
  expect(places.size, `different places in ${label}`).toBe(DISHES.length);
}

function expectSignShown(game: Game, words: string): void {
  const { width, height } = game.window();
  const label = `the sign in ${width}x${height}`;
  const signs = game.shown().filter(({ kind, text }) => kind === 'text' && text.startsWith(words));
  expect(signs, label).toHaveLength(1);
  const { settings } = buttonLayout(width, height);
  for (const sign of signs) {
    const box = boxOf(sign);
    expect(sign.fontSize, `${label}: size of the words`).toBeCloseTo(SIGN_FONT_SIZE * scaleOf({ width, height }), 1);
    expect(box.y, `${label}: top, under the clock`).toBeGreaterThanOrEqual(clockStripHeight(width, height) - TOLERANCE);
    expect(box.y + box.height, `${label}: bottom`).toBeLessThanOrEqual(height / 2);
    expect(box.x, `${label}: left, beside the settings button`).toBeGreaterThanOrEqual(settings.x + settings.radius);
    expect(box.x + box.width, `${label}: right`).toBeLessThanOrEqual(width);
    expect(Math.abs(middleOf(box).x - width / 2), `${label}: from the middle of the window`).toBeLessThanOrEqual(TOLERANCE);
  }
}

describe("the food on the table of McDonald's", () => {
  it('stands on the tray in front of the table, also all six dishes and after a turn of the window (TECH-132 AC6)', () => {
    const game = ordered(DISHES);
    game.run(COOKING_MS);
    expectFoodOnTray(game);
    for (const size of [...OTHER_WINDOWS, IPAD_LANDSCAPE]) {
      game.resize(size);
      expectFoodOnTray(game);
    }
  });
});

describe("the sign of McDonald's", () => {
  it('shows in the window while the food cooks, also after a turn of the window (TECH-132 AC5, AC9)', () => {
    const game = ordered(['cola']);
    expectSignShown(game, COOKING_WORDS);
    for (const size of [...OTHER_WINDOWS, IPAD_LANDSCAPE]) {
      game.resize(size);
      expectSignShown(game, COOKING_WORDS);
    }
  });

  it('shows in the window with the food on the table, also after a turn of the window (TECH-132 AC9)', () => {
    const game = ordered(['cola']);
    game.run(COOKING_MS);
    expectSignShown(game, ENJOY_WORDS);
    for (const size of [...OTHER_WINDOWS, IPAD_LANDSCAPE]) {
      game.resize(size);
      expectSignShown(game, ENJOY_WORDS);
    }
  });
});

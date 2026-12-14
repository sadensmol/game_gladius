import { afterEach, describe, expect, it, vi } from 'vitest';
import { nativeHud } from '../qa/school98/native-hud';
import { portalBox, portalCenter, portalHand, retreatRendered } from '../qa/club-entrance/fake-game';

import {
  DISH_APPLE_PIE,
  DISH_BURGER,
  DISH_COLA,
  DISH_FRIES,
  DISH_ICE_CREAM,
  DISH_NUGGETS,
  GIRL,
  GIRL_MOVING_FRONT,
  GIRL_MOVING_SIDE,
  MCDONALDS,
  MCDONALDS_COUNTER,
  MCDONALDS_DOOR,
  MCDONALDS_DOOR_OPEN,
  MCDONALDS_FLOOR,
  MCDONALDS_OPEN,
  MCDONALDS_TABLE,
  MCDONALDS_WALLPAPER,
} from '../assets';
import type { Character } from '../character';
import { GAME_CLOCK_KEY, GameClock } from '../game-clock';
import type { Language } from '../language';
import { DISHES, type Dish } from '../mcdonalds-order';
import { clockStripHeight } from './clock-place';
import { type MenuLayout, menuLayout } from './mcdonalds-menu';
import { type Box, type ButtonName, buttonLayout, CROSSED_HAND_COLOR, handPlace, TrainingScene } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const CHARACTER_KEY = 'character';
const CHARACTER_SETUP_KEY = 'character-setup';
const LANGUAGE_STORAGE_KEY = 'gladius.language';
const ROOM_WIDTH = 800;
const ROOM_HEIGHT = 600;
const FLOOR_TOP = 420;
const DOOR_WIDTH = 150;
// in the 400x280 picture of the house
const HOUSE: Box = { x: 0, y: 0, width: 400, height: 280 };
const HOUSE_DOORS: Box = { x: 156, y: 178, width: 88, height: 102 };
// in the 400x400 frame of a person the drawing is 240 wide, and the mouth is here
const DRAWN_WIDTH_SHARE = 240 / 400;
const MOUTH_SHARE = 118 / 400;
const TOLERANCE = 0.5;
// two pieces of a wall or a floor may lie over each other by this many pixels, so that no line shows between them
const SEAM = 2;

const FRAME_MS = 10;
const STEP_MS = 20;
const MAX_STEPS = 400;
const LONG_WALK_MS = 20_000;
const WALK_FRAME_MS = 500;
const JUMP_MS = 2_000;
// the next room opens within this time after the tap on the hand
const DOOR_TIME_MS = 1_000;
const COOKING_MS = 10_000;
const EATING_MS = 1_500;

const BLACK = 0x000000;
const FINGER = { id: 1, pointerId: 11 };

const NAMES: Readonly<Record<Language, Readonly<Record<Dish, string>>>> = {
  ka: {
    burger: 'ბურგერი',
    fries: 'კარტოფილი ფრი',
    nuggets: 'ნაგეთსები',
    cola: 'კოლა',
    iceCream: 'ნაყინი',
    applePie: 'ვაშლის ღვეზელი',
  },
  ru: { burger: 'Бургер', fries: 'Картошка фри', nuggets: 'Наггетсы', cola: 'Кола', iceCream: 'Мороженое', applePie: 'Яблочный пирожок' },
  uk: { burger: 'Бургер', fries: 'Картопля фрі', nuggets: 'Нагетси', cola: 'Кола', iceCream: 'Морозиво', applePie: 'Яблучний пиріжок' },
  en: { burger: 'Burger', fries: 'French fries', nuggets: 'Nuggets', cola: 'Cola', iceCream: 'Ice cream', applePie: 'Apple pie' },
};
const ORDER_WORDS: Readonly<Record<Language, string>> = { ka: 'შეკვეთა', ru: 'Заказать', uk: 'Замовити', en: 'Order' };
// the default language
const COOKING_WORDS = 'შეკვეთა მზადდება';
const ENJOY_WORDS = 'გემრიელად მიირთვით!';

type RoomData = NonNullable<Parameters<TrainingScene['create']>[0]>;
type RoomName = NonNullable<RoomData['room']>;
type HandName = Parameters<typeof handPlace>[0];
type WindowSize = { readonly width: number; readonly height: number };
type Point = { readonly x: number; readonly y: number };
type Picture = { readonly key: string; readonly url: string };
type Texture = { readonly url: string; readonly width: number; readonly height: number };
type Handler = (...args: unknown[]) => void;
type Listener = { readonly event: string; readonly handler: Handler; readonly context: unknown };
type End = 'left' | 'right';

type Shown = {
  readonly kind: 'image' | 'circle' | 'triangle' | 'graphics' | 'text' | 'rectangle';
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
  alpha: number;
  hitTest?: (point: Point) => boolean;
  // the width of a black border, 0 without one
  frame: number;
  readonly lineColors: number[];
  readonly listeners: Listener[];
};

type Game = {
  readonly room: () => RoomName | undefined;
  // the rooms opened after the first one
  readonly opened: () => readonly (RoomName | undefined)[];
  // other screens opened
  readonly starts: readonly string[];
  // what the player sees, back to front
  readonly shown: () => readonly Shown[];
  readonly pictures: (picture: Picture) => readonly Shown[];
  readonly window: () => WindowSize;
  readonly run: (ms: number, frameMs?: number) => void;
  readonly tap: (place: Point) => void;
  // a finger that stays on the glass
  readonly press: (place: Point) => void;
  readonly hold: (name: ButtonName, ms: number, frameMs?: number) => void;
  readonly resize: (size: WindowSize) => void;
};

const IPAD_LANDSCAPE: WindowSize = { width: 1180, height: 820 };
const IPAD_PORTRAIT: WindowSize = { width: 820, height: 1180 };
const EXTREME_WINDOWS: readonly WindowSize[] = [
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

const STREET: RoomData = { room: 'clubStreet', from: 'universityStreet' };
const RESTAURANT: RoomData = { room: 'mcdonalds', from: 'clubStreet' };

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

// an object as in Phaser: its origin is the middle, a scale multiplies its own size, and a new texture keeps the scale
function gameObject(shown: Shown, textures: ReadonlyMap<string, Texture>): object {
  let { displayWidth: ownWidth, displayHeight: ownHeight } = shown;
  const set = (changes: Partial<Shown>): object => Object.assign(shown, changes) && self;
  Object.defineProperty(shown, 'width', { get: () => shown.displayWidth });
  Object.defineProperty(shown, 'height', { get: () => shown.displayHeight });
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
      setAlpha: (alpha: number) => set({ alpha }),
      setInteractive: (area?: object, hit?: (area: object, x: number, y: number) => boolean) => set({ interactive: true,
        ...(area !== undefined && hit !== undefined ? { hitTest: (point: Point) => {
          const box = boxOf(shown);
          return hit(area, (point.x - box.x) * ownWidth / box.width, (point.y - box.y) * ownHeight / box.height);
        } } : {}) }),
      disableInteractive: () => set({ interactive: false }),
      removeInteractive: () => set({ interactive: false }),
      // with no width the border goes away
      setStrokeStyle: (lineWidth = 0, color = -1, alpha = 1) => set({ frame: color === BLACK && alpha > 0 ? lineWidth : 0 }),
      lineStyle: (_lineWidth: number, color: number) => shown.lineColors.push(color) && self,
      setText: (text: string | number) => set(wordsSize(String(text), shown.fontSize)),
      setFontSize: (size: string | number) => set(wordsSize(shown.text, Number.parseFloat(String(size)))),
      setTexture: (key: string) => {
        const { width = 1, height = 1 } = textures.get(shown.key) ?? {};
        const next = textures.get(key) ?? { width: 1, height: 1 };
        return set({ key, displayWidth: (shown.displayWidth * next.width) / width, displayHeight: (shown.displayHeight * next.height) / height });
      },
      destroy: () => set({ visible: false, interactive: false }),
      on: (event: string, handler: Handler, context?: unknown) => shown.listeners.push({ event, handler, context }) && self,
    }),
  );
  return self;
}

// the training screen as Phaser runs it: a restart takes effect after the frame
function openGame(first: RoomData, size: WindowSize = IPAD_LANDSCAPE): Game {
  const scene = new TrainingScene();
  let updateHud = (): void => undefined;
  const textures = new Map<string, Texture>();
  const opened: (RoomName | undefined)[] = [];
  const starts: string[] = [];
  const clock = new GameClock();
  let passedMs = 0;
  let data = first;
  let restarting = false;
  let objects: Shown[] = [];
  let resizeListeners: Handler[] = [];
  let shutdownListeners: Handler[] = [];

  const draw = (kind: Shown['kind'], own: Partial<Shown>): object => {
    const shown: Shown = {
      kind,
      key: '',
      text: '',
      fontSize: 16,
      x: 0,
      y: 0,
      originX: kind === 'text' ? 0 : 0.5,
      originY: kind === 'text' ? 0 : 0.5,
      displayWidth: 1,
      displayHeight: 1,
      depth: 0,
      visible: true,
      interactive: false,
      alpha: 1,
      frame: 0,
      lineColors: [],
      listeners: [],
      ...own,
    };
    objects.push(shown);
    return gameObject(shown, textures);
  };
  const scale = withFallback({
    width: size.width,
    height: size.height,
    on: (event: string, handler: Handler) => {
      if (event === 'resize') {
        resizeListeners.push(handler);
      }
    },
    off: (_event: string, handler: Handler) => {
      resizeListeners = resizeListeners.filter((listener) => listener !== handler);
    },
  });
  const registry = new Map<string, unknown>([
    [CHARACTER_KEY, PLAYER],
    [GAME_CLOCK_KEY, clock],
  ]);
  const listen = (event: string, handler: Handler): void => {
    if (event === 'shutdown') {
      shutdownListeners.push(handler);
    }
  };

  const open = (): void => {
    objects = [];
    Object.assign(scene, {
      scale,
      events: withFallback({ on: listen, once: listen }),
      add: withFallback({
        image: (x: number, y: number, key: string) => {
          const { width = 0, height = 0 } = textures.get(key) ?? {};
          return draw('image', { x, y, key, displayWidth: width, displayHeight: height });
        },
        circle: (x = 0, y = 0, radius = 128) => draw('circle', { x, y, displayWidth: 2 * radius, displayHeight: 2 * radius }),
        rectangle: (x = 0, y = 0, width = 128, height = 128) => draw('rectangle', { x, y, displayWidth: width, displayHeight: height }),
        triangle: (x = 0, y = 0) => draw('triangle', { x, y }),
        graphics: () => draw('graphics', {}),
        text: (x: number, y: number, text: string | number, style?: { readonly fontSize?: string | number }) =>
          draw('text', { x, y, ...wordsSize(String(text), Number.parseFloat(String(style?.fontSize ?? 16))) }),
      }),
      load: withFallback({
        // Phaser never loads a key twice
        svg: (key: string, url: string, raster?: { readonly width?: number; readonly height?: number }) =>
          textures.set(key, textures.get(key) ?? { url, width: raster?.width ?? 0, height: raster?.height ?? 0 }),
      }),
      input: withFallback({}),
      scene: withFallback({
        start: (key: string) => starts.push(key),
        launch: (key: string) => starts.push(key),
        restart: (next?: RoomData) => {
          opened.push(next?.room);
          data = next ?? data;
          restarting = true;
        },
      }),
      registry: { get: (key: string) => registry.get(key), has: (key: string) => registry.has(key) },
    });
    const hud = nativeHud(scene);
    Object.assign(scene, { scene: hud.plugin });
    updateHud = hud.update;
    scene.preload();
    scene.create(data);
  };
  open();

  const visible = (): readonly Shown[] => objects.filter((shown) => shown.visible && shown.alpha > 0).sort((a, b) => a.depth - b.depth);
  const run = (ms: number, frameMs = FRAME_MS): void => {
    for (let passed = 0; passed < ms; passed += frameMs) {
      clock.run(frameMs);
      passedMs += frameMs;
      scene.update(passedMs, frameMs);
      updateHud();
      if (restarting) {
        restarting = false;
        const leaving = shutdownListeners;
        shutdownListeners = [];
        for (const handler of leaving) {
          handler();
        }
        open();
      }
    }
  };
  // as in Phaser, only the object in front takes a touch, and a hidden one takes none
  const touched = (place: Point): Shown | undefined =>
    visible()
      .filter((shown) => shown.interactive && covers(shown, place))
      .at(-1);
  const fire = (target: Shown | undefined, events: readonly string[]): void => {
    for (const { handler, context } of target?.listeners.filter(({ event }) => events.includes(event)) ?? []) {
      handler.call(context, FINGER, 0, 0, { stopPropagation: () => undefined });
    }
  };

  return {
    room: () => data.room,
    opened: () => opened,
    starts,
    shown: visible,
    pictures: ({ url }) => visible().filter(({ kind, key }) => kind === 'image' && url !== '' && textures.get(key)?.url === url),
    window: () => ({ width: scale.width, height: scale.height }),
    run,
    tap: (place) => {
      const target = touched(place);
      fire(target, ['pointerdown']);
      fire(target, ['pointerup', 'pointerout']);
    },
    press: (place) => fire(touched(place), ['pointerdown']),
    hold: (name, ms, frameMs = FRAME_MS) => {
      const button = touched(buttonLayout(scale.width, scale.height)[name]);
      expect(button, `a button "${name}" to tap`).toBeDefined();
      fire(button, ['pointerdown']);
      run(ms, frameMs);
      fire(button, ['pointerup', 'pointerout']);
    },
    resize: (next) => {
      Object.assign(scale, next);
      for (const handler of [...resizeListeners]) {
        handler({ ...next });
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
  return x >= box.x - TOLERANCE && x <= box.x + box.width + TOLERANCE && y >= box.y - TOLERANCE && y <= box.y + box.height + TOLERANCE;
}

function covers(shown: Shown, place: Point): boolean {
  if (shown.hitTest !== undefined) return shown.hitTest(place);
  return shown.kind === 'circle' ? Math.hypot(place.x - shown.x, place.y - shown.y) <= shown.displayWidth / 2 : isInside(place, boxOf(shown));
}

function areApart(a: Box, b: Box): boolean {
  return a.x + a.width <= b.x + TOLERANCE || b.x + b.width <= a.x + TOLERANCE || a.y + a.height <= b.y + TOLERANCE || b.y + b.height <= a.y + TOLERANCE;
}

function scaleOf({ width, height }: WindowSize): number {
  return Math.min(width / ROOM_WIDTH, height / ROOM_HEIGHT);
}

function expectNear(actual: number, expected: number, label: string, tolerance = TOLERANCE): void {
  expect(Math.abs(actual - expected), `${label}: ${actual} against ${expected}`).toBeLessThanOrEqual(tolerance);
}

function onlyPicture(game: Game, picture: Picture): Shown {
  const { width, height } = game.window();
  const [found, ...more] = game.pictures(picture);
  expect(more, `${game.room()} in ${width}x${height}: more pictures ${picture.key}`).toEqual([]);
  return found ?? expect.fail(`${game.room()} in ${width}x${height}: no picture ${picture.key}`);
}

function personFrame(game: Game): Box {
  const body = [GIRL, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE].flatMap((picture) => game.pictures(picture))[0];
  return body === undefined ? expect.fail(`no character in the room "${game.room()}"`) : boxOf(body);
}

// the left and right edge of the drawing and the line it stands on
function personOf(game: Game): { readonly left: number; readonly right: number; readonly feet: number } {
  const { x, y, width, height } = personFrame(game);
  const side = (width * (1 - DRAWN_WIDTH_SHARE)) / 2;
  return { left: x + side, right: x + width - side, feet: y + height };
}

// the doors in the house in the middle of the street
function houseDoors(game: Game): Box {
  const box = portalBox(game.room(), 'restaurant', game.shown()) ?? expect.fail('the restaurant aperture must render');
  return { x: box.left, y: box.top, width: box.width, height: box.height };
}

function placeOf(game: Game, part: HandName): Point {
  const { width, height } = game.window();
  const box = portalBox(game.room(), part, game.shown());
  return box === undefined ? handPlace(part, width, height) : portalHand(box, game.shown()) ?? portalCenter(box);
}

function isHandShown(game: Game, part: HandName): boolean {
  const { x, y } = placeOf(game, part);
  return game.shown().some((shown) => shown.kind === 'circle' && shown.interactive && Math.hypot(shown.x - x, shown.y - y) <= TOLERANCE);
}

function isHandCrossedOut(game: Game, part: HandName): boolean {
  const { x, y } = placeOf(game, part);
  return game
    .shown()
    .some((shown) => shown.kind === 'graphics' && Math.hypot(shown.x - x, shown.y - y) <= TOLERANCE && shown.lineColors.includes(CROSSED_HAND_COLOR));
}

function tapHand(game: Game, part: HandName): void {
  game.tap(placeOf(game, part));
}

function walkToHand(game: Game, end: End, part: HandName): void {
  for (let step = 0; step < MAX_STEPS && !isHandShown(game, part); step += 1) {
    const person = personOf(game);
    game.hold(placeOf(game, part).x < (person.left + person.right) / 2 ? 'left' : 'right', STEP_MS, STEP_MS);
  }
  expect(isHandShown(game, part), `${game.room()}: the hand on "${part}"`).toBe(true);
}

function walkToEnd(game: Game, end: End): void {
  game.hold(end, LONG_WALK_MS, WALK_FRAME_MS);
}

// into the next room, or nowhere
function goThrough(game: Game, part: HandName): void {
  tapHand(game, part);
  game.run(DOOR_TIME_MS);
}

// the bottom corner of the doors, far from the hand
function tapDoorCorner(game: Game, { x, y, width, height }: Box): void {
  game.tap({ x: x + 0.05 * width, y: y + 0.97 * height });
}

function menuOf(game: Game): MenuLayout {
  const { width, height } = game.window();
  return menuLayout(width, height);
}

function dishesShown(game: Game): readonly Dish[] {
  return DISHES.filter((dish) => game.pictures(DISH_PICTURES[dish]).length > 0);
}

function isWordShown(game: Game, words: string): boolean {
  return game.shown().some(({ kind, text }) => kind === 'text' && text === words);
}

function expectNoSign(game: Game): void {
  const signs = game.shown().filter(({ kind, text }) => kind === 'text' && (text.startsWith(COOKING_WORDS) || text === ENJOY_WORDS));
  expect(signs.map(({ text }) => text), 'the sign').toEqual([]);
}

function openRestaurantMenu(game: Game): void {
  walkToHand(game, 'right', 'counter');
  tapHand(game, 'counter');
  game.run(FRAME_MS);
  expect(dishesShown(game), 'the dishes in the menu').toEqual(DISHES);
}

function atMenu(size?: WindowSize): Game {
  const game = openGame(RESTAURANT, size);
  openRestaurantMenu(game);
  return game;
}

function tapDish(game: Game, dish: Dish): void {
  game.tap(middleOf(menuOf(game).dishes[dish]));
  game.run(FRAME_MS);
}

function tapOrder(game: Game): void {
  game.tap(middleOf(menuOf(game).order));
  game.run(FRAME_MS);
}

function ordered(...dishes: readonly Dish[]): Game {
  const game = atMenu();
  for (const dish of dishes) {
    tapDish(game, dish);
  }
  tapOrder(game);
  return game;
}

// the character at the table with its food
function atTable(...dishes: readonly Dish[]): Game {
  const game = ordered(...dishes);
  game.run(COOKING_MS);
  walkToHand(game, 'right', 'table');
  return game;
}

function frameOf(game: Game, dish: Dish): number {
  const { x, y } = middleOf(menuOf(game).dishes[dish]);
  return Math.max(
    0,
    ...game
      .shown()
      .filter((shown) => shown.kind === 'rectangle' && Math.hypot(middleOf(boxOf(shown)).x - x, middleOf(boxOf(shown)).y - y) <= TOLERANCE)
      .map(({ frame }) => frame),
  );
}

function expectDishCards(game: Game, language: Language): void {
  for (const dish of DISHES) {
    const card = menuOf(game).dishes[dish];
    const picture = boxOf(onlyPicture(game, DISH_PICTURES[dish]));
    expect(isInside(middleOf(picture), card), `the picture of "${dish}" on its card`).toBe(true);
    const names = game
      .shown()
      .filter(({ kind, text }) => kind === 'text' && text === NAMES[language][dish])
      .map(boxOf);
    expect(names, `the name of "${dish}" in "${language}"`).toHaveLength(1);
    for (const name of names) {
      expect(isInside(middleOf(name), card), `the name of "${dish}" on its card`).toBe(true);
      expect(name.width, `the width of the name of "${dish}"`).toBeLessThanOrEqual(card.width + TOLERANCE);
    }
  }
}

function expectMenuFits(game: Game): void {
  const { width, height } = game.window();
  const { dishes, order, close } = menuOf(game);
  const boxes = [...DISHES.map((dish) => ({ name: dish, box: dishes[dish] })), { name: 'order', box: order }, { name: 'close', box: close }];
  for (const [index, { name, box }] of boxes.entries()) {
    const label = `"${name}" in ${width}x${height}`;
    expect(box.width, `${label}: width`).toBeGreaterThan(1);
    expect(box.height, `${label}: height`).toBeGreaterThan(1);
    expect(box.x, `${label}: left`).toBeGreaterThanOrEqual(-TOLERANCE);
    expect(box.x + box.width, `${label}: right`).toBeLessThanOrEqual(width + TOLERANCE);
    expect(box.y, `${label}: top, under the clock`).toBeGreaterThanOrEqual(clockStripHeight(width, height) - TOLERANCE);
    expect(box.y + box.height, `${label}: bottom`).toBeLessThanOrEqual(height + TOLERANCE);
    for (const other of boxes.slice(index + 1)) {
      expect(areApart(box, other.box), `${label} apart from "${other.name}"`).toBe(true);
    }
  }
  expectDishCards(game, 'ka');
}

// pieces in the shape of the picture, side by side over the whole width of the window, each from its top down to its end
function expectCovered(pieces: readonly Box[], size: { readonly width: number; readonly top: number; readonly bottom: number; readonly shape: number }, label: string): void {
  expect(pieces.length, `${label}: pieces`).toBeGreaterThan(0);
  let right = 0;
  for (const piece of [...pieces].sort((a, b) => a.x - b.x)) {
    expect(piece.x, `${label}: no gap`).toBeLessThanOrEqual(right + TOLERANCE);
    right = Math.max(right, piece.x + piece.width);
    expect(Math.abs(piece.y - size.top), `${label}: top ${piece.y} against ${size.top}`).toBeLessThanOrEqual(SEAM);
    expect(piece.y + piece.height, `${label}: down to its end`).toBeGreaterThanOrEqual(size.bottom - TOLERANCE);
    expect(Math.abs(piece.height - piece.width / size.shape), `${label}: shape`).toBeLessThanOrEqual(SEAM);
  }
  expect(right, `${label}: up to the right edge`).toBeGreaterThanOrEqual(size.width - TOLERANCE);
}

// the wall and the floor over the whole window, the furniture in it, and only the settings button under the clock
function expectRoomFits(game: Game): void {
  const { width, height } = game.window();
  const label = `McDonald's in ${width}x${height}`;
  const floorTop = (height * FLOOR_TOP) / ROOM_HEIGHT;
  for (const { picture, ...place } of [
    { picture: MCDONALDS_WALLPAPER, top: 0, bottom: floorTop, shape: 800 / 420 },
    { picture: MCDONALDS_FLOOR, top: floorTop, bottom: height, shape: 800 / 180 },
  ]) {
    expectCovered(game.pictures(picture).map(boxOf), { width, ...place }, `${label}: ${picture.key}`);
  }
  const furniture = [MCDONALDS_DOOR, MCDONALDS_COUNTER, MCDONALDS_TABLE].map((picture) => boxOf(onlyPicture(game, picture)));
  for (const [index, box] of furniture.entries()) {
    expect(box.x, `${label}: left of ${index}`).toBeGreaterThanOrEqual(-TOLERANCE);
    expect(box.x + box.width, `${label}: right of ${index}`).toBeLessThanOrEqual(width + TOLERANCE);
    expect(box.y + box.height, `${label}: bottom of ${index}`).toBeLessThanOrEqual(height + TOLERANCE);
    for (const other of furniture.slice(index + 1)) {
      expect(areApart(box, other), `${label}: ${index} apart from the next thing`).toBe(true);
    }
  }
  const { settings, gameSettings } = buttonLayout(width, height);
  const walls = game.pictures(MCDONALDS_WALLPAPER);
  const underClock = game
    .shown()
    .filter((shown) => !walls.includes(shown) && shown.kind !== 'graphics' && (shown.kind !== 'text' || shown.text !== ''))
    .filter((shown) => Math.hypot(shown.x - settings.x, shown.y - settings.y) > TOLERANCE)
    .filter((shown) => shown.kind !== 'circle' || Math.hypot(shown.x - gameSettings.x, shown.y - gameSettings.y) > TOLERANCE)
    .filter((shown) => boxOf(shown).y < clockStripHeight(width, height) - TOLERANCE);
  expect(underClock.map(({ kind, key, text }) => `${kind} ${key}${text}`), `${label}: under the clock`).toEqual([]);
}

// inside, and out again: beside the doors of the house
function visitRestaurant(): Game {
  const game = openGame(STREET);
  walkToHand(game, 'left', 'restaurant');
  goThrough(game, 'restaurant');
  expect(game.room()).toBe('mcdonalds');
  walkToHand(game, 'left', 'leftDoor');
  goThrough(game, 'leftDoor');
  expect(game.room()).toBe('clubStreet');
  return game;
}

function speak(language: string): void {
  vi.stubGlobal('localStorage', { getItem: (key: string) => (key === LANGUAGE_STORAGE_KEY ? language : null), setItem: () => undefined });
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the doors of McDonald's", () => {
  it('open from the plain hand or a tap on them, and lead inside (TECH-132 AC1)', () => {
    for (const tap of [(game: Game) => tapHand(game, 'restaurant'), (game: Game) => tapDoorCorner(game, houseDoors(game))]) {
      const game = openGame(STREET);
      walkToHand(game, 'left', 'restaurant');
      expect(isInside(placeOf(game, 'restaurant'), houseDoors(game)), 'the hand on the doors').toBe(true);
      expect(isHandCrossedOut(game, 'restaurant'), 'a crossed-out hand').toBe(false);
      expect(game.pictures(MCDONALDS_OPEN), 'the open doors before the tap').toEqual([]);

      tap(game);
      game.run(FRAME_MS);
      expect(game.pictures(MCDONALDS_OPEN), 'the open doors').toHaveLength(1);

      game.run(DOOR_TIME_MS);
      expect(game.room()).toBe('mcdonalds');
    }
  });

  it('open only in front of them, and once (TECH-132 AC1)', () => {
    const game = openGame(STREET);
    retreatRendered({ point: () => placeOf(game, 'restaurant'), personX: () => { const person = personOf(game); return (person.left + person.right) / 2; },
      near: () => isHandShown(game, 'restaurant'), hold: game.hold, window: game.window });
    expect(isHandShown(game, 'restaurant'), 'the hand far from the doors').toBe(false);
    tapDoorCorner(game, houseDoors(game));
    goThrough(game, 'restaurant');
    expect(game.opened(), 'rooms opened from afar').toEqual([]);

    walkToHand(game, 'left', 'restaurant');
    for (let tap = 0; tap < 4; tap += 1) {
      tapHand(game, 'restaurant');
      game.run(100);
    }
    game.run(DOOR_TIME_MS - 400);
    expect(game.opened(), 'rooms opened at the doors').toEqual(['mcdonalds']);
  });
});

describe("the room of McDonald's", () => {
  it('fills the window, and the character walks, jumps and opens the settings (TECH-132 AC2)', () => {
    const game = openGame(RESTAURANT);
    expectRoomFits(game);
    const before = personOf(game);
    game.hold('up', 160);
    expect(personOf(game).feet, 'feet in a jump').toBeLessThan(before.feet - 1);
    game.run(JUMP_MS);
    expectNear(personOf(game).feet, before.feet, 'feet after the jump');
    game.hold('right', 200);
    expect(personOf(game).left, 'a walk to the right').toBeGreaterThan(before.left + 1);

    game.tap(buttonLayout(IPAD_LANDSCAPE.width, IPAD_LANDSCAPE.height).settings);
    expect(game.starts, 'screens opened').toEqual([CHARACTER_SETUP_KEY]);
  });

  it('has a left door back to the street, beside the doors of the house (TECH-132 AC2)', () => {
    const game = visitRestaurant();
    const doors = houseDoors(game);
    const { right } = personOf(game);
    expect(right, 'the character left of the doors').toBeLessThanOrEqual(doors.x + TOLERANCE);
    expect(doors.x - right, 'near the doors').toBeLessThanOrEqual(DOOR_WIDTH * scaleOf(game.window()));
    onlyPicture(game, MCDONALDS);
    expect(isHandShown(game, 'restaurant'), 'the hand on the doors of the house').toBe(false);
    expect(isHandShown(game, 'leftDoor'), 'the hand on the club door').toBe(false);
  });

  it('opens its door only in front of it, and once (TECH-132 AC2)', () => {
    const game = openGame(RESTAURANT);
    const door = boxOf(onlyPicture(game, MCDONALDS_DOOR));
    expect(isHandShown(game, 'leftDoor'), 'the hand after the character came in').toBe(false);
    walkToEnd(game, 'right');
    tapDoorCorner(game, door);
    goThrough(game, 'leftDoor');
    expect(game.opened(), 'rooms opened from afar').toEqual([]);

    walkToHand(game, 'left', 'leftDoor');
    tapDoorCorner(game, door);
    game.run(FRAME_MS);
    expect(game.pictures(MCDONALDS_DOOR_OPEN), 'the open door').toHaveLength(1);
    tapHand(game, 'leftDoor');
    game.run(DOOR_TIME_MS);
    expect(game.opened(), 'rooms opened at the door').toEqual(['clubStreet']);
  });
});

describe('the menu at the counter', () => {
  it('shows six dishes with a picture and a name each (TECH-132 AC3)', () => {
    const game = openGame(RESTAURANT);
    walkToHand(game, 'right', 'counter');
    expect(isInside(placeOf(game, 'counter'), boxOf(onlyPicture(game, MCDONALDS_COUNTER))), 'the hand on the counter').toBe(true);
    expect(dishesShown(game), 'dishes before the tap').toEqual([]);
    tapHand(game, 'counter');
    game.run(FRAME_MS);
    expectDishCards(game, 'ka');
  });

  it('opens only at the counter (TECH-132 AC3)', () => {
    for (const end of ['left', 'right'] as const) {
      const game = openGame(RESTAURANT);
      walkToEnd(game, end);
      expect(isHandShown(game, 'counter'), `the hand on the counter from the ${end} end`).toBe(false);
      tapHand(game, 'counter');
      game.run(FRAME_MS);
      expect(dishesShown(game), `dishes from the ${end} end`).toEqual([]);

      walkToHand(game, end === 'left' ? 'right' : 'left', 'counter');
      tapHand(game, 'counter');
      game.run(FRAME_MS);
      expect(dishesShown(game), 'dishes at the counter').toEqual(DISHES);
    }
  });

  it('frames each chosen dish, and a second tap takes it back (TECH-132 AC4)', () => {
    const game = atMenu();
    const plain = frameOf(game, 'burger');
    tapDish(game, 'burger');
    tapDish(game, 'cola');
    expect(frameOf(game, 'burger'), 'the frame of the burger').toBeGreaterThan(plain);
    expect(frameOf(game, 'cola'), 'the frame of the cola').toBeGreaterThan(plain);
    expect(frameOf(game, 'fries'), 'the frame of the fries').toBe(plain);

    tapDish(game, 'burger');
    expect(frameOf(game, 'burger'), 'the frame of the burger after the second tap').toBe(plain);
    expect(frameOf(game, 'cola'), 'the frame of the cola').toBeGreaterThan(plain);
  });

  it('takes no order without a dish, and no order when it closes (TECH-132 AC4)', () => {
    const game = atMenu();
    tapOrder(game);
    expect(dishesShown(game), 'the menu after an empty order').toEqual(DISHES);
    expectNoSign(game);

    const plain = frameOf(game, 'cola');
    tapDish(game, 'cola');
    game.tap(middleOf(menuOf(game).close));
    game.run(COOKING_MS + DOOR_TIME_MS);
    expect(dishesShown(game), 'dishes after the menu closed').toEqual([]);
    expectNoSign(game);

    openRestaurantMenu(game);
    expect(frameOf(game, 'cola'), 'the frame of the cola in the next menu').toBe(plain);
  });

  it('keeps the character on its place while it is open (TECH-132 AC4)', () => {
    const game = openGame(RESTAURANT);
    walkToHand(game, 'right', 'counter');
    const buttons = buttonLayout(IPAD_LANDSCAPE.width, IPAD_LANDSCAPE.height);
    // one finger still walks while another one taps the hand
    game.press(buttons.right);
    tapHand(game, 'counter');
    game.run(FRAME_MS);
    expect(dishesShown(game), 'the dishes in the menu').toEqual(DISHES);
    const before = personOf(game);
    game.press(buttons.left);
    game.press(buttons.up);
    game.run(150);
    expectNear(personOf(game).left, before.left, 'the place of the character');
    expectNear(personOf(game).feet, before.feet, 'the feet of the character');
    game.tap(buttons.settings);
    expect(game.starts, 'screens opened').toEqual([]);

    game.tap(middleOf(menuOf(game).close));
    game.run(FRAME_MS);
    game.hold('left', 200);
    expect(personOf(game).left, 'a walk after the menu closed').toBeLessThan(before.left - 1);
  });

  it('speaks each language of the game (TECH-132 AC8)', () => {
    for (const language of ['ka', 'ru', 'uk', 'en'] as const) {
      speak(language);
      const game = atMenu();
      expectDishCards(game, language);
      expect(isWordShown(game, ORDER_WORDS[language]), `the words "${ORDER_WORDS[language]}"`).toBe(true);
    }
  });

  it('speaks Georgian when the saved language is unknown (TECH-132 AC8)', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    speak('xx');
    expectDishCards(atMenu(), 'ka');
  });
});

describe('the wait for the food', () => {
  it('counts ten seconds down while the character walks (TECH-132 AC5)', () => {
    const game = ordered('fries');
    expect(dishesShown(game), 'dishes after the order').toEqual([]);
    expect(isWordShown(game, `${COOKING_WORDS} · 10`), 'the sign after the order').toBe(true);
    const before = personOf(game).left;
    game.hold('right', 3_500);
    expect(personOf(game).left, 'a walk while the food cooks').toBeGreaterThan(before + 1);
    expect(isWordShown(game, `${COOKING_WORDS} · 7`), 'the sign after three and a half seconds').toBe(true);
    game.run(6_000);
    expect(isWordShown(game, `${COOKING_WORDS} · 1`), 'the sign in the last second').toBe(true);
    game.run(1_000);
    expect(isWordShown(game, ENJOY_WORDS), 'the sign with the food').toBe(true);
    expect(dishesShown(game), 'dishes on the tray').toEqual(['fries']);
  });

  it('allows no second order (TECH-132 AC5)', () => {
    const game = ordered('fries');
    for (const ms of [0, COOKING_MS]) {
      game.run(ms);
      const before = dishesShown(game);
      expect(before, 'dishes after the order').toEqual(ms === 0 ? [] : ['fries']);
      expect(isHandShown(game, 'counter'), 'the hand on the counter').toBe(false);
      tapHand(game, 'counter');
      game.run(FRAME_MS);
      expect(dishesShown(game), 'dishes after a tap on the counter').toEqual(before);
    }
  });
});

describe('the food on the table', () => {
  it('is exactly the chosen dishes, and the character eats one for each tap (TECH-132 AC6)', () => {
    const game = atTable('burger', 'fries', 'burger', 'cola');
    const table = boxOf(onlyPicture(game, MCDONALDS_TABLE));
    expect(isInside(placeOf(game, 'table'), table), 'the hand on the table').toBe(true);
    expect(dishesShown(game), 'dishes on the tray').toEqual(['fries', 'cola']);
    const places = [DISH_FRIES, DISH_COLA].map((picture) => middleOf(boxOf(onlyPicture(game, picture))));
    for (const { x } of places) {
      expect(x, 'a dish on the table').toBeGreaterThan(table.x);
      expect(x, 'a dish on the table').toBeLessThan(table.x + table.width);
    }
    expect(Math.abs((places[0]?.x ?? 0) - (places[1]?.x ?? 0)), 'one dish beside the other').toBeGreaterThan(1);

    tapHand(game, 'table');
    game.run(200);
    const frame = personFrame(game);
    const eaten = onlyPicture(game, DISH_FRIES);
    const mouth = middleOf(boxOf(eaten));
    expectNear(mouth.x, middleOf(frame).x, 'the dish at the mouth', 0.1 * frame.width);
    expectNear(mouth.y, frame.y + MOUTH_SHARE * frame.height, 'the height of the dish at the mouth', 0.06 * frame.height);
    const keys = game.shown().map(({ key }) => key);
    expect(keys.indexOf(eaten.key), 'the dish in front of the character').toBeGreaterThan(keys.indexOf(`room-${GIRL.key}`));

    const early = eaten.displayWidth;
    game.run(700);
    expect(onlyPicture(game, DISH_FRIES).displayWidth, 'the dish after a while').toBeLessThan(early - 1);
    game.run(EATING_MS - 900 + FRAME_MS);
    expect(dishesShown(game), 'dishes after the first one').toEqual(['cola']);
  });

  it('waits on the tray while the character eats another dish (TECH-132 AC6)', () => {
    const game = atTable('fries', 'cola');
    for (let tap = 0; tap < 4; tap += 1) {
      tapHand(game, 'table');
      game.run(100);
    }
    expect(dishesShown(game), 'dishes while the first one is eaten').toEqual(['fries', 'cola']);
    game.run(EATING_MS - 400 + FRAME_MS);
    game.run(2 * EATING_MS);
    expect(dishesShown(game), 'dishes after the first one').toEqual(['cola']);
  });

  it('makes room for a new order after the last dish (TECH-132 AC7)', () => {
    const game = atTable('fries', 'cola');
    for (const left of [['cola'], []]) {
      expect(isHandShown(game, 'table'), 'the hand on the table').toBe(true);
      tapHand(game, 'table');
      game.run(EATING_MS + FRAME_MS);
      expect(dishesShown(game), 'dishes on the tray').toEqual(left);
    }
    expect(isHandShown(game, 'table'), 'the hand on the empty table').toBe(false);
    expectNoSign(game);

    walkToHand(game, 'left', 'counter');
    tapHand(game, 'counter');
    game.run(FRAME_MS);
    tapDish(game, 'applePie');
    tapOrder(game);
    expect(isWordShown(game, `${COOKING_WORDS} · 10`), 'the sign after the second order').toBe(true);
  });
});

describe("McDonald's in every window", () => {
  it('fits an iPad held either way, also when it turns with the open menu (TECH-132 AC9)', () => {
    for (const size of [IPAD_LANDSCAPE, IPAD_PORTRAIT]) {
      expectRoomFits(openGame(RESTAURANT, size));
    }
    const game = atMenu(IPAD_LANDSCAPE);
    expectMenuFits(game);
    game.resize(IPAD_PORTRAIT);
    expectMenuFits(game);
    tapDish(game, 'cola');
    tapOrder(game);
    const sign = game.shown().find(({ kind, text }) => kind === 'text' && text.startsWith(COOKING_WORDS));
    expect(sign, 'the sign').toBeDefined();
    expectRoomFits(game);
  });

  it('fits a phone and a very wide and a very tall window (TECH-132 AC9)', () => {
    for (const size of EXTREME_WINDOWS) {
      const game = atMenu();
      game.resize(size);
      expectMenuFits(game);
      expectRoomFits(openGame(RESTAURANT, size));
    }
  });
});

describe("the street after a visit to McDonald's", () => {
  it('still leads around the corner (TECH-132 AC10)', () => {
    const game = visitRestaurant();
    walkToHand(game, 'right', 'door');
    goThrough(game, 'door');
    expect(game.opened()).toEqual(['mcdonalds', 'clubStreet', 'universityStreet']);
  });

  it("opens no door of McDonald's at the club door (TECH-132 AC10)", () => {
    const game = visitRestaurant();
    walkToHand(game, 'left', 'leftDoor');
    tapHand(game, 'leftDoor');
    game.run(FRAME_MS);
    onlyPicture(game, MCDONALDS);
    game.run(DOOR_TIME_MS);
    expect(game.opened().slice(2), 'rooms opened at the club door').not.toContain('mcdonalds');
  });
});

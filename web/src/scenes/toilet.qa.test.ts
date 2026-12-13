import { describe, expect, it, vi } from 'vitest';
import { nativeHud } from '../qa/school98/native-hud';

import {
  BATH,
  BED,
  BED_GIRL,
  BEDSIDE_TABLE,
  DOOR,
  DOOR_OPEN,
  EMBLEM,
  HALL_WALLPAPER,
  ROOM_FLOOR,
  ROOM_WALLPAPER,
  TOILET_DOOR,
  TOILET_DOOR_OPEN,
  TOILET_FLOOR,
  TOILET_FURNITURE,
  TOILET_WALLPAPER,
  WARDROBE,
} from '../assets';
import type { Character } from '../character';
import { type ButtonName, buttonLayout, handPlace, TrainingScene } from './training';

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
const PERSON_FLOOR_LINE = 580;
// a clock comes into the top of the window
const CLOCK_SHARE = 0.15;
// in the 400x400 frame of a person the drawing is 240 wide
const DRAWN_WIDTH_SHARE = 240 / 400;
const TOLERANCE = 0.5;
// two pieces of a wall or a floor may lie over each other by this many pixels, so that no line shows between them
const SEAM = 2;
const FRAME_MS = 10;
const FINGER = { id: 1, pointerId: 11 };

// longer than the walk of a child, which is slow, through the widest window, in frames that keep the test fast
const LONG_WALK_MS = 40_000;
const WALK_FRAME_MS = 500;
const LONG_FRAME_MS = 50;
const JUMP_MS = 2_000;
const SHORT_MS = 200;
// the next room opens within this time after the tap on the hand
const DOOR_TIME_MS = 1_000;

const DOOR_WIDTH = 150;
const DOOR_HEIGHT = 330;
const DOOR_GAP = 10;
// between a door and the character that came through it
const BESIDE_DOOR_GAP = 10;

// from the middle of the character to the middle of the hand, in the 800x600 room
const HAND_REACH = 75;

const CHILD_AGE = 3;
const ADULT_AGE = 30;

type RoomData = NonNullable<Parameters<TrainingScene['create']>[0]>;
type HandPart = Parameters<typeof handPlace>[0];
type WindowSize = { readonly width: number; readonly height: number };
type Point = { readonly x: number; readonly y: number };
type Box = { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
type Picture = { readonly key: string; readonly url: string };
type Texture = { readonly url: string; readonly width: number; readonly height: number };
type Handler = (...args: unknown[]) => void;
type Listener = { readonly event: string; readonly handler: Handler; readonly context: unknown };

type Shown = {
  readonly kind: 'image' | 'circle' | 'triangle' | 'graphics' | 'text';
  key: string;
  text: string;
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
  // the part of a picture that shows, in pixels of its texture; undefined shows all of it
  crop: Box | undefined;
  readonly listeners: Listener[];
};

type Game = {
  // what the player sees, back to front
  readonly shown: () => readonly Shown[];
  readonly texts: () => readonly Shown[];
  readonly restarts: readonly (RoomData | undefined)[];
  // other screens opened
  readonly starts: readonly string[];
  readonly textureOf: (shown: Shown) => Texture | undefined;
  readonly pictures: (picture: Picture) => readonly Shown[];
  readonly person: () => readonly Shown[];
  readonly window: () => WindowSize;
  readonly run: (ms: number, frameMs?: number) => void;
  readonly tap: (place: Point) => void;
  readonly hold: (name: ButtonName, ms: number, frameMs?: number) => void;
  readonly resize: (size: WindowSize) => void;
  // another screen starts this one, with the answers of the player
  readonly start: (data: RoomData, character?: Character) => void;
};

const IPAD_LANDSCAPE: WindowSize = { width: 1180, height: 820 };
const IPAD_PORTRAIT: WindowSize = { width: 820, height: 1180 };
const FOUR_TO_THREE: WindowSize = { width: 1024, height: 768 };
const VERY_WIDE: WindowSize = { width: 3840, height: 480 };
const VERY_TALL: WindowSize = { width: 320, height: 2160 };
const EVERY_WINDOW = [IPAD_LANDSCAPE, IPAD_PORTRAIT, FOUR_TO_THREE, VERY_WIDE, VERY_TALL];

// the smaller door of the player's room, next to the first one
const TOILET_DOOR_WIDTH = 110;
const TOILET_DOOR_HEIGHT = 300;
const BETWEEN_DOORS = 5;
const FURNITURE_WIDTH = 460;
const FURNITURE_HEIGHT = 310;
const FURNITURE_FLOOR_LINE = 550;
// the character starts away from the doors
const WIDE: WindowSize = { width: 2400, height: 800 };

const PLAYER: Character = { gender: 'girl', name: 'Nika', age: ADULT_AGE, belt: 'white', floor: 1, kimono: 'white', pet: 'none' };

const BEDROOM: RoomData = { room: 'bedroom' };
const TOILET: RoomData = { room: 'toilet', from: 'bedroom' };

const ROOM_URLS: ReadonlySet<string> = new Set(
  [
    ROOM_WALLPAPER,
    ROOM_FLOOR,
    BEDSIDE_TABLE,
    BED,
    BED_GIRL,
    EMBLEM,
    DOOR,
    DOOR_OPEN,
    TOILET_DOOR,
    TOILET_DOOR_OPEN,
    TOILET_WALLPAPER,
    TOILET_FLOOR,
    TOILET_FURNITURE,
    BATH,
    WARDROBE,
  ].map(({ url }) => url),
);

// any method this test does not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

// an object as in Phaser: its origin is the middle, a scale multiplies its own size, and a new texture keeps the scale
function gameObject(shown: Shown, textures: ReadonlyMap<string, Texture>): object {
  const { displayWidth: ownWidth, displayHeight: ownHeight } = shown;
  const set = (changes: Partial<Shown>): object => Object.assign(shown, changes) && self;
  const self: object = withFallback(
    Object.assign(shown, {
      setOrigin: (originX = 0.5, originY = originX) => set({ originX, originY }),
      setPosition: (x = 0, y = x) => set({ x, y }),
      setX: (x: number) => set({ x }),
      setY: (y: number) => set({ y }),
      setDisplaySize: (displayWidth: number, displayHeight: number) => set({ displayWidth, displayHeight }),
      setScale: (x: number, y = x) => set({ displayWidth: x * ownWidth, displayHeight: y * ownHeight }),
      setDepth: (depth: number) => set({ depth }),
      setTint: (tint: number) => set({ tint }),
      setVisible: (visible: boolean) => set({ visible }),
      setInteractive: () => set({ interactive: true }),
      disableInteractive: () => set({ interactive: false }),
      setCrop: (left?: number, top = 0, width = 0, height = 0) => set({ crop: left === undefined ? undefined : { left, top, width, height } }),
      setText: (text: string | number) => set({ text: String(text) }),
      setFontSize: (size: string | number) => set(textSize(shown.text, size)),
      setTexture: (key: string) => {
        const { width = 1, height = 1 } = textures.get(shown.key) ?? {};
        const next = textures.get(key) ?? { width: 1, height: 1 };
        return set({ key, displayWidth: (shown.displayWidth * next.width) / width, displayHeight: (shown.displayHeight * next.height) / height });
      },
      destroy: () => set({ visible: false }),
      on: (event: string, handler: Handler, context?: unknown) => shown.listeners.push({ event, handler, context }) && self,
    }),
  );
  return self;
}

// about the size of the digits: a fake screen has no font
function textSize(text: string, fontSize: string | number): Pick<Shown, 'displayWidth' | 'displayHeight'> {
  const size = Number.parseFloat(String(fontSize));
  return { displayWidth: 0.6 * size * text.length, displayHeight: size };
}

// the training screen as Phaser runs it: a restart takes effect after the frame and gives its data to the screen
function openGame(first: RoomData, size: WindowSize = IPAD_LANDSCAPE, player: Character = PLAYER): Game {
  const scene = new TrainingScene();
  let updateHud = (): void => undefined;
  const textures = new Map<string, Texture>();
  const restarts: (RoomData | undefined)[] = [];
  const starts: string[] = [];
  let character = player;
  let data = first;
  let restarting = false;
  // another screen is open
  let isLeft = false;
  let objects: Shown[] = [];
  let resizeListeners: Listener[] = [];
  let sceneListeners: Listener[] = [];
  let now = 1_000;

  const draw = (kind: Shown['kind'], own: Partial<Shown>): object => {
    const shown: Shown = {
      kind,
      key: '',
      text: '',
      x: 0,
      y: 0,
      originX: kind === 'text' ? 0 : 0.5,
      originY: kind === 'text' ? 0 : 0.5,
      displayWidth: 1,
      displayHeight: 1,
      depth: 0,
      tint: undefined,
      visible: true,
      interactive: false,
      crop: undefined,
      listeners: [],
      ...own,
    };
    objects.push(shown);
    return gameObject(shown, textures);
  };
  const scale = withFallback({
    width: size.width,
    height: size.height,
    on: (event: string, handler: Handler, context?: unknown) => {
      if (event === 'resize') {
        resizeListeners.push({ event, handler, context });
      }
    },
    off: (_event: string, handler: Handler) => {
      resizeListeners = resizeListeners.filter((listener) => listener.handler !== handler);
    },
  });
  const listen = (event: string, handler: Handler, context?: unknown): unknown => sceneListeners.push({ event, handler, context });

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
        triangle: (x = 0, y = 0) => draw('triangle', { x, y }),
        graphics: () => draw('graphics', {}),
        text: (x: number, y: number, text: string | number, style?: { readonly fontSize?: string | number }) =>
          draw('text', { x, y, text: String(text), ...textSize(String(text), style?.fontSize ?? 16) }),
      }),
      load: withFallback({
        // Phaser never loads a key twice
        svg: (key: string, url: string, raster?: { readonly width?: number; readonly height?: number }) =>
          textures.set(key, textures.get(key) ?? { url, width: raster?.width ?? 0, height: raster?.height ?? 0 }),
      }),
      input: withFallback({}),
      scene: withFallback({
        launch: (key: string) => starts.push(key),
        start: (key: string) => {
          starts.push(key);
          isLeft = true;
        },
        restart: (next?: RoomData) => {
          restarts.push(next);
          data = next ?? data;
          restarting = true;
        },
      }),
      registry: { get: (key: string) => (key === CHARACTER_KEY ? character : undefined), has: (key: string) => key === CHARACTER_KEY },
    });
    const hud = nativeHud(scene);
    Object.assign(scene, { scene: hud.plugin });
    updateHud = hud.update;
    scene.preload();
    scene.create(data);
  };
  const close = (): void => {
    const leaving = sceneListeners.filter(({ event }) => event === 'shutdown');
    sceneListeners = [];
    for (const { handler, context } of leaving) {
      handler.call(context);
    }
  };
  open();

  const visible = (): readonly Shown[] => objects.filter((shown) => shown.visible).sort((a, b) => a.depth - b.depth);
  const run = (ms: number, frameMs = FRAME_MS): void => {
    for (let passed = 0; passed < ms && !isLeft; passed += frameMs) {
      now += frameMs;
      scene.update(now, frameMs);
      updateHud();
      if (restarting) {
        restarting = false;
        close();
        open();
      }
    }
  };
  // as in Phaser, a hidden object takes no touch
  const touched = (place: Point): Shown | undefined =>
    visible()
      .filter((shown) => shown.interactive && covers(shown, place))
      .at(-1);
  const fire = (target: Shown | undefined, event: 'pointerdown' | 'pointerup' | 'pointerout'): void => {
    for (const { handler, context } of target?.listeners.filter((listener) => listener.event === event) ?? []) {
      handler.call(context, FINGER, 0, 0, { stopPropagation: () => undefined });
    }
  };

  return {
    shown: visible,
    texts: () => visible().filter(({ kind }) => kind === 'text'),
    restarts,
    starts,
    textureOf: ({ key }) => textures.get(key),
    pictures: ({ url }) => visible().filter(({ kind, key }) => kind === 'image' && url !== '' && textures.get(key)?.url === url),
    person: () => visible().filter(({ kind, key }) => kind === 'image' && !ROOM_URLS.has(textures.get(key)?.url ?? '')),
    window: () => ({ width: scale.width, height: scale.height }),
    run,
    tap: (place) => {
      const target = touched(place);
      fire(target, 'pointerdown');
      fire(target, 'pointerup');
      fire(target, 'pointerout');
      if (isLeft) {
        close();
      }
    },
    hold: (name, ms, frameMs = FRAME_MS) => {
      const button = touched(buttonLayout(scale.width, scale.height)[name]);
      expect(button, `a button "${name}" to tap`).toBeDefined();
      fire(button, 'pointerdown');
      run(ms, frameMs);
      fire(button, 'pointerup');
      fire(button, 'pointerout');
    },
    resize: ({ width, height }) => {
      Object.assign(scale, { width, height });
      for (const { handler, context } of [...resizeListeners]) {
        handler.call(context, { width, height });
      }
    },
    start: (next, changed = character) => {
      close();
      isLeft = false;
      character = changed;
      data = next;
      open();
    },
  };
}

function boxOf({ x, y, originX, originY, displayWidth, displayHeight }: Shown): Box {
  return { left: x - originX * displayWidth, top: y - originY * displayHeight, width: displayWidth, height: displayHeight };
}

function covers(shown: Shown, { x, y }: Point): boolean {
  if (shown.kind !== 'image') {
    return Math.hypot(x - shown.x, y - shown.y) <= shown.displayWidth / 2;
  }
  const { left, top, width, height } = boxOf(shown);
  return x >= left && x <= left + width && y >= top && y <= top + height;
}

// the left and right edge of the drawing and the line it stands on
function personOf(game: Game): { readonly left: number; readonly right: number; readonly feet: number } {
  const [body] = game.person();
  expect(body, 'the character in the room').toBeDefined();
  if (body === undefined) {
    throw new Error('no character in the room');
  }
  const { left, top, width, height } = boxOf(body);
  const side = (width * (1 - DRAWN_WIDTH_SHARE)) / 2;
  return { left: left + side, right: left + width - side, feet: top + height };
}

// what the player sees of the character, wherever it stands
function lookOf(game: Game): unknown[] {
  return game.person().map((shown) => ({ url: game.textureOf(shown)?.url, tint: shown.tint, width: shown.displayWidth, height: shown.displayHeight }));
}

function scaleOf({ width, height }: WindowSize): number {
  return Math.min(width / ROOM_WIDTH, height / ROOM_HEIGHT);
}

function expectNear(actual: number, expected: number, label: string): void {
  expect(Math.abs(actual - expected), `${label}: ${actual} against ${expected}`).toBeLessThanOrEqual(TOLERANCE);
}

function only(game: Game, picture: Picture, label: string): Shown {
  const { width, height } = game.window();
  const found = game.pictures(picture);
  const [shown] = found;
  expect(found, `${label} in ${width}x${height}: one picture ${picture.key}`).toHaveLength(1);
  if (shown === undefined) {
    throw new Error(`${label}: no picture ${picture.key}`);
  }
  return shown;
}

function expectPresent(game: Game, picture: Picture, label: string): void {
  expect(game.pictures(picture).length, `${label}: pictures ${picture.key}`).toBeGreaterThan(0);
}

// pieces in the shape of the picture, side by side over the whole width of the window, each from its top down to its end
function expectCovered(pieces: readonly Box[], size: { readonly width: number; readonly top: number; readonly bottom: number; readonly shape: number }, label: string): void {
  expect(pieces.length, `${label}: pieces`).toBeGreaterThan(0);
  let right = 0;
  for (const piece of [...pieces].sort((a, b) => a.left - b.left)) {
    expect(piece.left, `${label}: no gap`).toBeLessThanOrEqual(right + TOLERANCE);
    right = Math.max(right, piece.left + piece.width);
    expect(Math.abs(piece.top - size.top), `${label}: top ${piece.top} against ${size.top}`).toBeLessThanOrEqual(SEAM);
    expect(piece.top + piece.height, `${label}: down to its end`).toBeGreaterThanOrEqual(size.bottom - TOLERANCE);
    expect(Math.abs(piece.height - piece.width / size.shape), `${label}: shape`).toBeLessThanOrEqual(SEAM);
  }
  expect(right, `${label}: up to the right edge`).toBeGreaterThanOrEqual(size.width - TOLERANCE);
}

function expectWallsAndFloor(game: Game, wallpaper: Picture, floor: Picture, label: string): void {
  const { width, height } = game.window();
  const where = `${label} in ${width}x${height}`;
  const floorTop = (height * FLOOR_TOP) / ROOM_HEIGHT;
  expectCovered(game.pictures(wallpaper).map(boxOf), { width, top: 0, bottom: floorTop, shape: 800 / 420 }, `${where}: the wallpaper`);
  expectCovered(game.pictures(floor).map(boxOf), { width, top: floorTop, bottom: height, shape: 800 / 180 }, `${where}: the floor`);
}

function expectDoorBox(game: Game, picture: Picture, end: 'left' | 'right', label: string): void {
  const { width, height } = game.window();
  const where = `${label} in ${width}x${height}: ${picture.key}`;
  const scale = scaleOf({ width, height });
  const box = boxOf(only(game, picture, label));
  expectNear(box.width, DOOR_WIDTH * scale, `${where}: width`);
  expectNear(box.height, DOOR_HEIGHT * scale, `${where}: height`);
  expectNear(box.left, end === 'left' ? DOOR_GAP * scale : width - (DOOR_GAP + DOOR_WIDTH) * scale, `${where}: left edge`);
  expectNear(box.top + box.height, (height * FLOOR_TOP) / ROOM_HEIGHT, `${where}: stands where the floor starts`);
}

function isHandShown(game: Game, part: HandPart): boolean {
  const { width, height } = game.window();
  const { x, y, radius } = handPlace(part, width, height);
  return game
    .shown()
    .some(
      ({ kind, interactive, ...at }) =>
        kind === 'circle' && interactive && Math.hypot(at.x - x, at.y - y) <= TOLERANCE && Math.abs(at.displayWidth - 2 * radius) <= TOLERANCE,
    );
}

function tapHand(game: Game, part: HandPart): void {
  const { width, height } = game.window();
  game.tap(handPlace(part, width, height));
}

// near two corners of the door, far from the hand in its middle
function tapPicture(game: Game, picture: Picture, label: string): void {
  const { left, top, width, height } = boxOf(only(game, picture, label));
  for (const share of [0.05, 0.95]) {
    game.tap({ x: left + share * width, y: top + share * height });
  }
}

function walk(game: Game, name: 'left' | 'right'): void {
  game.hold(name, LONG_WALK_MS, WALK_FRAME_MS);
}

// to the first place where all these hands show
function walkTo(game: Game, name: 'left' | 'right', ...parts: readonly HandPart[]): void {
  for (let step = 0; step < 1_000 && !parts.every((part) => isHandShown(game, part)); step += 1) {
    game.hold(name, FRAME_MS);
  }
  for (const part of parts) {
    expect(isHandShown(game, part), `the hand on the ${part}`).toBe(true);
  }
}

function expectBeside(game: Game, picture: Picture, side: 'left' | 'right', label: string): void {
  const { width, height } = game.window();
  const where = `${label} in ${width}x${height}`;
  const door = boxOf(only(game, picture, label));
  const { left, right, feet } = personOf(game);
  const gap = side === 'right' ? left - (door.left + door.width) : door.left - right;
  expectNear(gap, BESIDE_DOOR_GAP * scaleOf({ width, height }), `${where}: from ${picture.key} to the character`);
  expect(left, `${where}: left edge of the character`).toBeGreaterThanOrEqual(-TOLERANCE);
  expect(right, `${where}: right edge of the character`).toBeLessThanOrEqual(width + TOLERANCE);
  expectNear(feet, (height * PERSON_FLOOR_LINE) / ROOM_HEIGHT, `${where}: feet of the character`);
}

// the character has the look of the player's room, walks, jumps and opens the settings
function expectPlayable(game: Game, picture: Picture, away: 'left' | 'right', label: string): void {
  expectPresent(game, picture, label);
  expect(lookOf(game), `${label}: look of the character`).toEqual(lookOf(openGame({ room: 'bedroom' }, game.window())));
  const start = personOf(game);
  game.hold('up', 160);
  expect(personOf(game).feet, `${label}: feet in a jump`).toBeLessThan(start.feet - 1);
  game.run(JUMP_MS);
  expect(personOf(game), `${label}: the character after the jump`).toEqual(start);
  game.hold(away, SHORT_MS);
  const moved = personOf(game).left - start.left;
  expect(away === 'left' ? -moved : moved, `${label}: a walk to the ${away}`).toBeGreaterThan(1);

  const { width, height } = game.window();
  game.tap(buttonLayout(width, height).settings);
  expect(game.starts, `${label}: screens opened`).toEqual([CHARACTER_SETUP_KEY]);
}

// the player sees only the wall and the settings button there
function expectTopFree(game: Game, wallpaper: Picture, label: string): void {
  const { width, height } = game.window();
  expectPresent(game, wallpaper, label);
  const walls = game.pictures(wallpaper);
  const { settings, gameSettings } = buttonLayout(width, height);
  const person = game.person();
  const above = game
    .shown()
    .filter((shown) => shown.kind !== 'graphics' && !walls.includes(shown) && !person.includes(shown) && Math.hypot(shown.x - settings.x, shown.y - settings.y) > TOLERANCE)
    .filter((shown) => shown.kind !== 'circle' || Math.hypot(shown.x - gameSettings.x, shown.y - gameSettings.y) > TOLERANCE)
    .filter((shown) => seenBoxOf(game, shown).top < CLOCK_SHARE * height - TOLERANCE);
  expect(
    above.map(({ kind, key, text, y }) => `${kind} ${key}${text} at ${y}`),
    `${label} in ${width}x${height}: objects in the place of the clock`,
  ).toEqual([]);
}

// the part of a picture that its crop leaves
function seenBoxOf(game: Game, shown: Shown): Box {
  const box = boxOf(shown);
  const texture = game.textureOf(shown);
  if (shown.crop === undefined || texture === undefined) {
    return box;
  }
  const across = box.width / texture.width;
  const down = box.height / texture.height;
  return {
    left: box.left + across * shown.crop.left,
    top: box.top + down * shown.crop.top,
    width: across * shown.crop.width,
    height: down * shown.crop.height,
  };
}

function roomsOpened(game: Game): readonly (string | undefined)[] {
  return game.restarts.map((data) => data?.room);
}

function expectToiletDoor(game: Game, label: string): void {
  const { width, height } = game.window();
  const where = `${label} in ${width}x${height}`;
  const scale = scaleOf({ width, height });
  const picture = only(game, TOILET_DOOR, label);
  const box = boxOf(picture);
  const firstDoor = boxOf(only(game, DOOR, label));

  expectNear(box.width, TOILET_DOOR_WIDTH * scale, `${where}: width of the toilet door`);
  expectNear(box.height, TOILET_DOOR_HEIGHT * scale, `${where}: height of the toilet door`);
  expectNear(box.left + box.width, firstDoor.left - BETWEEN_DOORS * scale, `${where}: right edge of the toilet door`);
  expectNear(box.top + box.height, (height * FLOOR_TOP) / ROOM_HEIGHT, `${where}: the toilet door stands where the floor starts`);
  const order = game.shown();
  expect(order.indexOf(picture), `${where}: the toilet door in front of the wall`).toBeGreaterThan(order.indexOf(only(game, ROOM_WALLPAPER, label)));
  expect(order.indexOf(picture), `${where}: the toilet door behind the bed and the character`).toBeLessThan(
    Math.min(...[only(game, BED, label), ...game.person()].map((shown) => order.indexOf(shown))),
  );
}

function expectEmblemClear(game: Game, label: string): void {
  const { width, height } = game.window();
  const where = `${label} in ${width}x${height}`;
  const emblem = boxOf(only(game, EMBLEM, label));
  expectNear(emblem.left + emblem.width / 2, width / 2, `${where}: middle of the emblem`);
  expectNear(emblem.width, emblem.height, `${where}: the emblem stays round`);
  expect(emblem.width, `${where}: size of the emblem`).toBeGreaterThan(0.1 * Math.min(width, height));
  expect(Math.min(emblem.left, emblem.top), `${where}: the emblem whole`).toBeGreaterThanOrEqual(-TOLERANCE);
  for (const door of [boxOf(only(game, TOILET_DOOR, label)), boxOf(only(game, DOOR, label))]) {
    const isBeside = emblem.left + emblem.width <= door.left + TOLERANCE;
    const isAbove = emblem.top + emblem.height <= door.top + TOLERANCE;
    expect(isBeside || isAbove, `${where}: no door covers the emblem`).toBe(true);
  }
}

function expectToiletRoom(game: Game, label: string): void {
  const { width, height } = game.window();
  const where = `${label} in ${width}x${height}`;
  const scale = scaleOf({ width, height });
  expectWallsAndFloor(game, TOILET_WALLPAPER, TOILET_FLOOR, label);
  expectDoorBox(game, DOOR, 'left', label);
  const picture = only(game, TOILET_FURNITURE, label);
  const furniture = boxOf(picture);
  expectNear(furniture.width, FURNITURE_WIDTH * scale, `${where}: width of the furniture`);
  expectNear(furniture.height, FURNITURE_HEIGHT * scale, `${where}: height of the furniture`);
  expectNear(furniture.left + furniture.width / 2, width / 2, `${where}: the furniture in the middle`);
  expectNear(furniture.top + furniture.height, (height * FLOOR_TOP) / ROOM_HEIGHT + (FURNITURE_FLOOR_LINE - FLOOR_TOP) * scale, `${where}: from the wall to the bottom of the furniture`);

  const order = game.shown();
  const behind = [TOILET_WALLPAPER, TOILET_FLOOR].flatMap((own) => game.pictures(own).map((shown) => order.indexOf(shown)));
  const layers = [Math.max(...behind), order.indexOf(picture), Math.min(...game.person().map((shown) => order.indexOf(shown)))];
  expect(layers, `${where}: wallpaper and floor, furniture and character back to front`).toEqual([...layers].sort((a, b) => a - b));
  for (const other of [ROOM_WALLPAPER, ROOM_FLOOR, BEDSIDE_TABLE, BED, EMBLEM, HALL_WALLPAPER, TOILET_DOOR]) {
    expect(game.pictures(other), `${where}: ${other.key} of another room`).toEqual([]);
  }
}

describe('the toilet door', () => {
  it("stands left of the first door of the player's room, smaller, and the emblem is whole and clear of both (TECH-122 AC13)", () => {
    const game = openGame(BEDROOM);

    expectToiletDoor(game, 'the room');
    expectEmblemClear(game, 'the room');
  });

  it('stands there and leaves the emblem clear in every window shape and after each of several resizes (TECH-122 AC13)', () => {
    const resized = openGame(BEDROOM, { width: 0, height: 0 });
    for (const size of [...EVERY_WINDOW, WIDE]) {
      const game = openGame(BEDROOM, size);
      resized.resize(size);

      for (const [opened, label] of [
        [game, 'the room'],
        [resized, 'after a resize'],
      ] as const) {
        expectToiletDoor(opened, label);
        expectEmblemClear(opened, label);
      }
    }
  });

  it('shows its hand in each step of a walk only while the character is at it, for a child and a grown-up (TECH-122 AC13)', () => {
    for (const age of [CHILD_AGE, ADULT_AGE]) {
      const game = openGame(BEDROOM, WIDE, { ...PLAYER, age });
      const door = boxOf(only(game, TOILET_DOOR, `age ${age}`));
      let stepsAtDoor = 0;

      for (let step = 0; step < 200; step += 1) {
        game.hold('right', LONG_FRAME_MS, LONG_FRAME_MS);
        const { left, right } = personOf(game);
        const away = Math.abs((left + right) / 2 - door.left - door.width / 2);
        const depthIn = HAND_REACH * scaleOf(WIDE) - away;
        if (Math.abs(depthIn) > 1) {
          expect(isHandShown(game, 'toiletDoor'), `age ${age}, from ${left} to ${right}: the hand`).toBe(depthIn > 0);
        }
        stepsAtDoor += depthIn > 1 ? 1 : 0;
      }
      expect(stepsAtDoor, `age ${age}: steps at the door`).toBeGreaterThan(0);
    }
  });

  it('opens on a tap on its hand or on itself, and the toilet room opens within a second, with the character beside its left door (TECH-122 AC14)', () => {
    const taps: readonly ((game: Game) => void)[] = [(game) => tapHand(game, 'toiletDoor'), (game) => tapPicture(game, TOILET_DOOR, 'the room')];
    for (const tap of taps) {
      const game = openGame(BEDROOM);
      const closed = boxOf(only(game, TOILET_DOOR, 'the room'));
      walkTo(game, 'left', 'toiletDoor');

      tap(game);
      game.run(FRAME_MS);

      expect(boxOf(only(game, TOILET_DOOR_OPEN, 'the room after the tap')), 'place of the open door').toEqual(closed);
      expect(game.pictures(TOILET_DOOR), 'the closed toilet door after the tap').toEqual([]);
      only(game, DOOR, 'the first door, closed');
      game.run(DOOR_TIME_MS);
      expectPresent(game, TOILET_WALLPAPER, 'the toilet room');
      expectBeside(game, DOOR, 'right', 'the toilet room');
      expect(isHandShown(game, 'leftDoor'), 'the hand beside the left door').toBe(false);
    }
  });

  it('opens the toilet room once after several taps on both doors, and nothing on a tap away from it (TECH-122 AC14)', () => {
    const game = openGame(BEDROOM);
    walk(game, 'left');
    tapHand(game, 'toiletDoor');
    tapPicture(game, TOILET_DOOR, 'the room');
    game.run(2 * DOOR_TIME_MS);
    expect(roomsOpened(game), 'rooms opened away from the door').toEqual([]);

    walkTo(game, 'right', 'toiletDoor', 'door');
    for (let tap = 0; tap < 20; tap += 1) {
      tapHand(game, 'toiletDoor');
      tapHand(game, 'door');
      game.run(100);
    }

    expect(roomsOpened(game), 'rooms opened').toEqual(['toilet']);
    expectPresent(game, TOILET_WALLPAPER, 'the toilet room');
  });
});

describe('the toilet room', () => {
  it('covers the window with tiles and furniture, and has nothing of another room (TECH-122 AC15)', () => {
    expectToiletRoom(openGame(TOILET), 'the toilet room');
  });

  it('covers the window in every window shape and after each of several resizes (TECH-122 AC15)', () => {
    const resized = openGame(TOILET, { width: 0, height: 0 });
    for (const size of EVERY_WINDOW) {
      expectToiletRoom(openGame(TOILET, size), 'the toilet room');
      resized.resize(size);
      expectToiletRoom(resized, 'the toilet room after a resize');
    }
  });

  it("has a left door back to the player's room, with the character beside the toilet door (TECH-122 AC16)", () => {
    const game = openGame(TOILET);
    walk(game, 'left');
    expect(isHandShown(game, 'leftDoor'), 'the hand in front of the left door').toBe(true);

    tapHand(game, 'leftDoor');
    game.run(FRAME_MS);
    only(game, DOOR_OPEN, 'the left door after the tap');
    game.run(DOOR_TIME_MS);

    expect(roomsOpened(game), 'rooms opened').toEqual(['bedroom']);
    expectBeside(game, TOILET_DOOR, 'left', "the player's room");
    expect(isHandShown(game, 'toiletDoor'), 'the hand beside the toilet door').toBe(false);
  });

  it('puts a child and a grown-up beside the toilet door in every window shape (TECH-122 AC16)', () => {
    for (const size of EVERY_WINDOW) {
      for (const age of [CHILD_AGE, ADULT_AGE]) {
        const label = `age ${age}`;
        const game = openGame(TOILET, size, { ...PLAYER, age });
        expectBeside(game, DOOR, 'right', `${label}, the toilet room`);
        walk(game, 'left');
        tapHand(game, 'leftDoor');
        game.run(DOOR_TIME_MS);

        expectBeside(game, TOILET_DOOR, 'left', `${label}, the player's room`);
        expect(isHandShown(game, 'toiletDoor'), `${label}: the hand beside the toilet door`).toBe(false);
      }
    }
  });

  it('has the character that walks, jumps and opens the settings (TECH-122 AC17)', () => {
    expectPlayable(openGame(TOILET), TOILET_WALLPAPER, 'right', 'the toilet room');
  });

  it('keeps a child and a grown-up in the window from edge to edge (TECH-122 AC17)', () => {
    for (const age of [CHILD_AGE, ADULT_AGE]) {
      const game = openGame(TOILET, WIDE, { ...PLAYER, age });
      expectPresent(game, TOILET_WALLPAPER, `age ${age}`);

      walk(game, 'left');
      expectNear(personOf(game).left, 0, `age ${age}: left edge of the character`);
      walk(game, 'right');
      expectNear(personOf(game).right, WIDE.width, `age ${age}: right edge of the character`);
    }
  });

  it('leaves the top of the window free for a clock, in every window shape (TECH-122 AC18)', () => {
    for (const size of EVERY_WINDOW) {
      const game = openGame(TOILET, size);
      expectTopFree(game, TOILET_WALLPAPER, 'the toilet room');
      walk(game, 'left');
      expect(isHandShown(game, 'leftDoor'), 'the hand of the left door').toBe(true);
      expectTopFree(game, TOILET_WALLPAPER, 'the toilet room with the hand');
    }
  });
});

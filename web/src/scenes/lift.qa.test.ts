import { describe, expect, it, vi } from 'vitest';
import { nativeHud } from '../qa/school98/native-hud';

import {
  BED,
  BEDSIDE_TABLE,
  CORRIDOR_WALLPAPER,
  DOOR,
  DOOR_OPEN,
  EMBLEM,
  HOUSE_DOOR,
  KITCHEN_FLOOR,
  LIFT_DOORS,
  LIFT_DOORS_OPEN,
  LIFT_FLOOR,
  LIFT_LANDING,
  LIFT_WALLPAPER,
  ROOM_FLOOR,
  ROOM_WALLPAPER,
  TOILET_DOOR,
} from '../assets';
import { type Character, type Floor, FLOORS } from '../character';
import { isSchoolGoal } from '../qa/school98/legacy-goal';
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
const JUMP_MS = 2_000;
const SHORT_MS = 200;
// the next room opens within this time after the tap on the hand
const DOOR_TIME_MS = 1_000;

const DOOR_WIDTH = 150;
const DOOR_HEIGHT = 330;
const DOOR_GAP = 10;
// between a door and the character that came through it
const BESIDE_DOOR_GAP = 10;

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

// the lift goes down and up one floor in this time
const FLOOR_MS = 1_000;
const BUTTONS = 5;
// from the arrival of the lift, or from the start of a floor
const MOMENT_MS = 300;
const GROUND_FLOOR = 0;
// the display of the floor number, in the picture of the lift doors
const SIGN_SHARE = 50 / 330;

const PLAYER: Character = { gender: 'girl', name: 'Nika', age: ADULT_AGE, belt: 'white', floor: 3, kimono: 'white', pet: 'none' };

const CORRIDOR: RoomData = { room: 'corridor', from: 'kitchen' };
const CABIN_DOWN: RoomData = { room: 'lift', from: 'corridor' };
const CABIN_UP: RoomData = { room: 'lift', from: 'ground' };
const GROUND: RoomData = { room: 'ground', from: 'lift' };

const ROOM_URLS: ReadonlySet<string> = new Set(
  [
    ROOM_WALLPAPER,
    ROOM_FLOOR,
    BEDSIDE_TABLE,
    BED,
    EMBLEM,
    DOOR,
    DOOR_OPEN,
    HOUSE_DOOR,
    TOILET_DOOR,
    KITCHEN_FLOOR,
    CORRIDOR_WALLPAPER,
    LIFT_WALLPAPER,
    LIFT_FLOOR,
    LIFT_DOORS,
    LIFT_DOORS_OPEN,
    LIFT_LANDING,
  ].map(({ url }) => url),
);

function onFloor(floor: Floor, age: number = ADULT_AGE): Character {
  return { ...PLAYER, floor, age };
}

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

function roomOf(game: Game): string | undefined {
  if (game.pictures(LIFT_WALLPAPER).length > 0) {
    return 'cabin';
  }
  if (game.pictures(CORRIDOR_WALLPAPER).length > 0) {
    return game.pictures(DOOR).length > 0 ? 'corridor' : 'ground floor';
  }
  return undefined;
}

// whole over the closed or open doors of the lift, in the top of their frame
function expectSign(game: Game, floor: number, label: string): void {
  const { width, height } = game.window();
  const where = `${label} in ${width}x${height}`;
  const signs = game.texts().filter(({ text }) => !isSchoolGoal(text) && /^\d+$/.test(text));
  expect(signs.map(({ text }) => text), `${where}: floor signs`).toEqual([String(floor)]);
  const [lift] = [...game.pictures(LIFT_DOORS), ...game.pictures(LIFT_DOORS_OPEN)];
  const [sign] = signs;
  expect(lift, `${where}: the lift`).toBeDefined();
  if (lift === undefined || sign === undefined) {
    return;
  }
  const doors = boxOf(lift);
  const digits = boxOf(sign);
  expectNear(digits.left + digits.width / 2, doors.left + doors.width / 2, `${where}: middle of the sign`);
  expect(digits.top, `${where}: top of the sign`).toBeGreaterThanOrEqual(doors.top - TOLERANCE);
  expect(digits.top + digits.height, `${where}: bottom of the sign`).toBeLessThanOrEqual(doors.top + SIGN_SHARE * doors.height + TOLERANCE);
  const order = game.shown();
  expect(order.indexOf(sign), `${where}: the sign in front of the lift`).toBeGreaterThan(order.indexOf(lift));
}

function expectCorridor(game: Game, floor: number, label: string): void {
  expectWallsAndFloor(game, CORRIDOR_WALLPAPER, KITCHEN_FLOOR, label);
  expectDoorBox(game, DOOR, 'left', label);
  expectDoorBox(game, LIFT_DOORS, 'right', label);
  expectSign(game, floor, label);
}

function expectGroundFloor(game: Game, label: string): void {
  expectWallsAndFloor(game, CORRIDOR_WALLPAPER, KITCHEN_FLOOR, label);
  expect([...game.pictures(DOOR), ...game.pictures(DOOR_OPEN)], `${label}: doors beside the lift`).toEqual([]);
  expectDoorBox(game, LIFT_DOORS, 'right', label);
  expectSign(game, GROUND_FLOOR, label);
}

// the signs a moment after the start of each floor of a ride
function ride(game: Game, floors: readonly number[], label: string): void {
  expect(roomOf(game), `${label}: the room at the start`).toBe('cabin');
  game.run(MOMENT_MS);
  floors.forEach((floor, index) => {
    if (index > 0) {
      game.run(FLOOR_MS);
    }
    expectSign(game, floor, `${label}, floor ${floor}`);
    const isThere = index === floors.length - 1;
    expect(game.pictures(LIFT_DOORS_OPEN), `${label}, floor ${floor}: open doors`).toHaveLength(isThere ? 1 : 0);
    expect(game.pictures(LIFT_DOORS), `${label}, floor ${floor}: closed doors`).toHaveLength(isThere ? 0 : 1);
  });
}

function floorsDown(floor: Floor): readonly number[] {
  return [5, 4, 3, 2, 1, 0].filter((passed) => passed <= floor);
}

function floorsUp(floor: Floor): readonly number[] {
  return [0, 1, 2, 3, 4, 5].filter((passed) => passed <= floor);
}

// how far each passing floor moves down in each frame, while it stays the same floor
function landingMoves(game: Game, ms: number): readonly number[] {
  const moves: number[] = [];
  let before = new Map<Shown, number>();
  for (let passed = 0; passed < ms; passed += FRAME_MS) {
    game.run(FRAME_MS);
    const now = new Map(game.pictures(LIFT_LANDING).map((shown) => [shown, boxOf(shown).top]));
    for (const [shown, top] of now) {
      const old = before.get(shown);
      if (old !== undefined && old !== top) {
        moves.push(top - old);
      }
    }
    before = now;
  }
  return moves;
}

describe('the corridor', () => {
  it('covers the window, with a door at the left end and the lift at the right end, and the floor over the lift (TECH-122 AC3)', () => {
    const game = openGame(CORRIDOR);

    expectCorridor(game, PLAYER.floor, 'the corridor');
    expect(game.pictures(BED), 'the bed of another room').toEqual([]);
  });

  it('shows each floor from 1 to 5, in every window shape and after each of several resizes (TECH-122 AC3)', () => {
    for (const floor of FLOORS) {
      for (const size of EVERY_WINDOW) {
        expectCorridor(openGame(CORRIDOR, size, onFloor(floor)), floor, `floor ${floor}`);
      }
    }
    const game = openGame(CORRIDOR, { width: 0, height: 0 });
    for (const size of EVERY_WINDOW) {
      game.resize(size);

      expectCorridor(game, PLAYER.floor, 'after a resize');
    }
  });

  it('has the character that walks, jumps and opens the settings (TECH-122 AC10)', () => {
    expectPlayable(openGame(CORRIDOR), CORRIDOR_WALLPAPER, 'right', 'the corridor');
  });
});

describe('the lift', () => {
  it('opens on a tap on its hand or on its doors, and the cabin opens within a second (TECH-122 AC5)', () => {
    const taps: readonly ((game: Game) => void)[] = [(game) => tapHand(game, 'door'), (game) => tapPicture(game, LIFT_DOORS, 'the lift')];
    for (const tap of taps) {
      const game = openGame(CORRIDOR);
      walk(game, 'right');
      expect(isHandShown(game, 'door'), 'the hand in front of the lift').toBe(true);

      tap(game);
      game.run(FRAME_MS);

      only(game, LIFT_DOORS_OPEN, 'the lift after the tap');
      expect(game.pictures(LIFT_DOORS), 'closed doors after the tap').toEqual([]);
      game.run(DOOR_TIME_MS);
      expect(roomOf(game), 'the room behind the doors').toBe('cabin');
    }
  });

  it('shows its hand and takes a tap only in front of it, and opens the cabin once after several taps (TECH-122 AC5)', () => {
    const game = openGame(CORRIDOR);
    expect(isHandShown(game, 'door'), 'the hand away from the lift').toBe(false);
    tapHand(game, 'door');
    tapPicture(game, LIFT_DOORS, 'the lift');
    game.run(2 * DOOR_TIME_MS);
    expect(roomOf(game), 'the room after a tap away from the lift').toBe('corridor');

    walk(game, 'right');
    for (let tap = 0; tap < 4; tap += 1) {
      tapHand(game, 'door');
      game.run(100);
    }
    game.run(DOOR_TIME_MS - 400);

    expect(
      game.restarts.map((data) => data?.room),
      'rooms opened',
    ).toEqual(['lift']);
  });

  it('counts down from the chosen floor to 0, one floor per second (TECH-122 AC6)', () => {
    const game = openGame(CABIN_DOWN);

    expectSign(game, PLAYER.floor, 'at the start');
    ride(game, floorsDown(PLAYER.floor), 'the ride');
  });

  it('counts down to 0 from each floor from 1 to 5, also after a resize (TECH-122 AC6)', () => {
    for (const floor of FLOORS) {
      const game = openGame(CABIN_DOWN, IPAD_LANDSCAPE, onFloor(floor));

      game.resize(IPAD_PORTRAIT);

      expectWallsAndFloor(game, LIFT_WALLPAPER, LIFT_FLOOR, `the cabin from floor ${floor}`);
      expectDoorBox(game, LIFT_DOORS, 'right', `the cabin from floor ${floor}`);
      ride(game, floorsDown(floor), `the ride from floor ${floor}`);
    }
  });

  it('shows the floors that pass upward in its doors on the ride down, and none after it (TECH-122 AC7)', () => {
    const game = openGame(CABIN_DOWN);

    const moves = landingMoves(game, PLAYER.floor * FLOOR_MS - MOMENT_MS);

    const upward = moves.filter((move) => move < 0);
    expect(upward.length, 'frames in which a floor moves up').toBeGreaterThan(50);
    // a new floor starts again at the bottom
    expect(moves.length - upward.length, 'jumps back to the bottom').toBeLessThanOrEqual(2 * PLAYER.floor);
    const doors = boxOf(only(game, LIFT_DOORS, 'the cabin'));
    const landings = game.pictures(LIFT_LANDING).map((shown) => seenBoxOf(game, shown));
    expect(landings.length, 'floors behind the doors').toBeGreaterThan(0);
    for (const { left, top, width, height } of landings) {
      expect(left, 'left edge of the floor, inside the doors').toBeGreaterThanOrEqual(doors.left - TOLERANCE);
      expect(top, 'top of the floor, under the sign').toBeGreaterThanOrEqual(doors.top + SIGN_SHARE * doors.height - TOLERANCE);
      expect(left + width, 'right edge of the floor, inside the doors').toBeLessThanOrEqual(doors.left + doors.width + TOLERANCE);
      expect(top + height, 'bottom of the floor, inside the doors').toBeLessThanOrEqual(doors.top + doors.height + TOLERANCE);
    }

    game.run(2 * MOMENT_MS);
    expect(game.pictures(LIFT_LANDING), 'floors behind the open doors').toEqual([]);
  });

  it('opens its doors at 0, and the ground floor within a second, with the character beside the lift (TECH-122 AC8)', () => {
    const game = openGame(CABIN_DOWN);
    ride(game, floorsDown(PLAYER.floor), 'the ride');

    game.run(DOOR_TIME_MS - MOMENT_MS);

    expect(roomOf(game), 'the room after the ride').toBe('ground floor');
    expectGroundFloor(game, 'the ground floor');
    expectBeside(game, LIFT_DOORS, 'left', 'the ground floor');
    expect(isHandShown(game, 'door'), 'the hand beside the lift').toBe(false);
  });

  it('has no hand in the cabin, and the character walks, jumps and opens the settings (TECH-122 AC10)', () => {
    const game = openGame(CABIN_DOWN, IPAD_LANDSCAPE, onFloor(5));

    const roundButtons = (): number => game.shown().filter(({ kind, interactive }) => kind === 'circle' && interactive).length;
    expect(roundButtons(), 'round buttons at the start').toBe(BUTTONS);
    game.hold('right', SHORT_MS);
    expect(roundButtons(), 'round buttons in front of the doors').toBe(BUTTONS);
    game.start(CABIN_DOWN);
    expectPlayable(game, LIFT_WALLPAPER, 'left', 'the cabin');
  });

  it('does not open its doors on a tap during the ride, and a ride ends when the player opens the settings (TECH-122 AC10)', () => {
    const game = openGame(CABIN_DOWN, IPAD_LANDSCAPE, onFloor(5));
    game.hold('right', SHORT_MS);
    tapHand(game, 'door');
    tapPicture(game, LIFT_DOORS, 'the cabin');
    game.run(DOOR_TIME_MS);
    expect(roomOf(game), 'the room after the taps').toBe('cabin');
    only(game, LIFT_DOORS, 'the cabin after the taps');

    game.tap(buttonLayout(IPAD_LANDSCAPE.width, IPAD_LANDSCAPE.height).settings);
    game.start({ room: 'bedroom' });
    game.run(6 * FLOOR_MS);

    only(game, BED, "the player's room after the settings");
    expect(game.restarts, 'rooms opened by the ride').toEqual([]);
  });

  it('starts from the new floor after a change in the settings, in the corridor and on the ride (TECH-122 AC11)', () => {
    const game = openGame(CORRIDOR, IPAD_LANDSCAPE, onFloor(2));
    expectSign(game, 2, 'before the change');

    game.tap(buttonLayout(IPAD_LANDSCAPE.width, IPAD_LANDSCAPE.height).settings);
    game.start({ room: 'bedroom' }, onFloor(5));
    game.start(CORRIDOR);

    expectSign(game, 5, 'after the change');
    game.start(CABIN_DOWN);
    ride(game, floorsDown(5), 'the ride after the change');
  });

  it('goes up to the new floor after a change during a ride or on the ground floor (TECH-122 AC11)', () => {
    for (const before of [CABIN_DOWN, GROUND]) {
      const game = openGame(before, IPAD_LANDSCAPE, onFloor(4));
      game.run(FLOOR_MS);
      game.tap(buttonLayout(IPAD_LANDSCAPE.width, IPAD_LANDSCAPE.height).settings);

      game.start(CABIN_UP, onFloor(1));

      ride(game, floorsUp(1), `the ride after ${before.room}`);
      game.run(DOOR_TIME_MS - MOMENT_MS);
      expectCorridor(game, 1, `the corridor after ${before.room}`);
    }
  });
});

describe('the ground floor', () => {
  it('has the lift that goes back up to the corridor, with the character beside the lift (TECH-122 AC9)', () => {
    const game = openGame(GROUND);
    expectGroundFloor(game, 'the ground floor');
    walk(game, 'right');
    expect(isHandShown(game, 'door'), 'the hand in front of the lift').toBe(true);

    tapHand(game, 'door');
    game.run(FRAME_MS);
    only(game, LIFT_DOORS_OPEN, 'the lift after the tap');
    game.run(DOOR_TIME_MS);
    expect(roomOf(game), 'the room behind the doors').toBe('cabin');
    game.run(PLAYER.floor * FLOOR_MS + DOOR_TIME_MS);

    expect(roomOf(game), 'the room after the ride up').toBe('corridor');
    expectCorridor(game, PLAYER.floor, 'the corridor');
    expectBeside(game, LIFT_DOORS, 'left', 'the corridor');
  });

  it('has the lift that counts up from 0 to each floor from 1 to 5, and ends in the corridor in every window shape (TECH-122 AC9)', () => {
    for (const [index, floor] of FLOORS.entries()) {
      const size = EVERY_WINDOW[index] ?? IPAD_LANDSCAPE;
      const game = openGame(CABIN_UP, size, onFloor(floor, index % 2 === 0 ? CHILD_AGE : ADULT_AGE));

      ride(game, floorsUp(floor), `the ride to floor ${floor}`);
      game.run(DOOR_TIME_MS - MOMENT_MS);

      expectCorridor(game, floor, `floor ${floor}`);
      expectBeside(game, LIFT_DOORS, 'left', `floor ${floor}`);
    }
  });

  it('has the character that walks, jumps and opens the settings (TECH-122 AC10)', () => {
    const game = openGame(GROUND);
    expectGroundFloor(game, 'the ground floor');
    expectPlayable(game, CORRIDOR_WALLPAPER, 'left', 'the ground floor');
  });
});

describe('the top of the window', () => {
  it('is free for a clock in the corridor, the cabin and the ground floor, in every window shape (TECH-122 AC18)', () => {
    for (const size of EVERY_WINDOW) {
      for (const { data, wallpaper } of [
        { data: CORRIDOR, wallpaper: CORRIDOR_WALLPAPER },
        { data: CABIN_DOWN, wallpaper: LIFT_WALLPAPER },
        { data: CABIN_UP, wallpaper: LIFT_WALLPAPER },
        { data: GROUND, wallpaper: CORRIDOR_WALLPAPER },
      ]) {
        const game = openGame(data, size);
        for (let moment = 0; moment < 5; moment += 1) {
          expectTopFree(game, wallpaper, `${data.room} at ${moment * MOMENT_MS} ms`);
          game.run(MOMENT_MS);
        }
      }
      const game = openGame(CORRIDOR, size);
      walk(game, 'right');
      expect(isHandShown(game, 'door'), 'the hand of the lift').toBe(true);
      expectTopFree(game, CORRIDOR_WALLPAPER, 'the corridor with the hand');
    }
  });
});

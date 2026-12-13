import { afterEach, assert, describe, expect, it, vi } from 'vitest';
import { nativeHud } from '../qa/school98/native-hud';

import {
  BEDSIDE_TABLE,
  BOY,
  BOY_GI,
  BOY_GI_MOVING_FRONT,
  BOY_GI_MOVING_SIDE,
  BOY_GI_SITTING,
  BOY_HAIR,
  BOY_HOME_CLOTHES,
  BOY_HOME_CLOTHES_SITTING,
  BOY_MOVING_FRONT,
  BOY_MOVING_SIDE,
  BOY_SITTING,
  CORRIDOR_WALLPAPER,
  DOOR,
  DOOR_OPEN,
  GIRL,
  GIRL_GI,
  GIRL_GI_MOVING_FRONT,
  GIRL_GI_MOVING_SIDE,
  GIRL_GI_SITTING,
  GIRL_HAIR,
  GIRL_HOME_CLOTHES,
  GIRL_HOME_CLOTHES_SITTING,
  GIRL_MOVING_FRONT,
  GIRL_MOVING_SIDE,
  GIRL_SITTING,
  KIMONO,
  KITCHEN_WALLPAPER,
  LIFT_WALLPAPER,
  PLATE,
  SOFA,
  TOILET_FURNITURE,
  TOILET_WALLPAPER,
  WARDROBE,
  WARDROBE_OPEN,
  WORN_BELT_GREY_WHITE,
  WORN_BELT_WHITE,
} from '../assets';
import { type Belt, type Character, completeCharacter, type Gender, type Kimono, KIMONO_COLORS, withDefaultAnswers } from '../character';
import { loadCharacterDraft, saveCharacterDraft } from '../character-memory';
import { METRO_ROOMS } from './metro-rooms';
import { type Box, type ButtonName, buttonLayout, type ButtonPlace, handPlace, TrainingScene } from './training';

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
// a person stands on this line of the room height, nearer than the furniture
const PERSON_FLOOR_LINE = 580;
// the clock has the top of the window
const CLOCK_SHARE = 0.15;
// in pixels, and smaller with the room in a window smaller than 800x600
const HAND_RADIUS = 30;
// from the middle of the character to the middle of the hand, in the 800x600 room
const HAND_REACH = 75;
const TOLERANCE = 0.5;
const FRAME_MS = 16;
const FINGER = { id: 1, pointerId: 11 };

// longer than the walk of a child, which is slow, through the widest window, in frames that keep the test fast
const LONG_WALK_MS = 40_000;
const WALK_FRAME_MS = 500;
const STEP_MS = 50;
const SHORT_MS = 200;
const IN_AIR_MS = 100;
const JUMP_MS = 2_000;
// longer than a door takes to open
const DOOR_TIME_MS = 1_000;
// the lift passes one floor in this time
const FLOOR_MS = 1_000;

const CHILD_AGE = 3;
const ADULT_AGE = 30;
const WHITE = 0xffffff;
const BLUE = 0x1f4fb4;
const RED = 0xd8342c;
const ORANGE = 0xf28c28;
const GREEN = 0x2e9a4a;
// the sleeves and the trousers of the home clothes, near and far
const HOME_LIMB_COLORS: readonly number[] = [0xffffff, 0xe4e4e4, 0x2f6fbf, 0x285fa4];

type RoomData = NonNullable<Parameters<TrainingScene['create']>[0]>;
type HandPart = Parameters<typeof handPlace>[0];
type WindowSize = { readonly width: number; readonly height: number };
type Point = { readonly x: number; readonly y: number };
type Picture = { readonly key: string; readonly url: string };
type Way = 'left' | 'right';
type PointerEvent = 'pointerdown' | 'pointerup' | 'pointerout';
type Handler = (...args: unknown[]) => void;
type Listener = { readonly event: string; readonly handler: Handler; readonly context: unknown };

type Shown = {
  readonly kind: 'image' | 'circle' | 'triangle' | 'graphics';
  key: string;
  x: number;
  y: number;
  originX: number;
  originY: number;
  displayWidth: number;
  displayHeight: number;
  depth: number;
  alpha: number;
  tint: number | undefined;
  visible: boolean;
  interactive: boolean;
  flipX: boolean;
  angle: number;
  // the part of a picture that shows; undefined shows all of it
  crop: readonly unknown[] | undefined;
  // of a drawing
  colors: readonly number[];
  readonly listeners: Listener[];
};

type Game = {
  // what the player sees, back to front
  readonly shown: () => readonly Shown[];
  readonly pictures: (...pictures: readonly Picture[]) => readonly Shown[];
  readonly restarts: readonly (RoomData | undefined)[];
  // other screens opened
  readonly starts: readonly string[];
  readonly window: () => WindowSize;
  readonly run: (ms: number, frameMs?: number) => void;
  readonly tap: (place: Point) => void;
  readonly press: (name: ButtonName) => void;
  readonly lift: (name: ButtonName) => void;
  readonly resize: (size: WindowSize) => void;
  // another screen starts this one, with the answers of the player
  readonly start: (data: RoomData, character: Character) => void;
};

const IPAD_LANDSCAPE: WindowSize = { width: 1180, height: 820 };
const IPAD_PORTRAIT: WindowSize = { width: 820, height: 1180 };
const FOUR_TO_THREE: WindowSize = { width: 1024, height: 768 };
const LANDSCAPE_DESKTOP: WindowSize = { width: 1280, height: 720 };
const VERY_WIDE: WindowSize = { width: 3840, height: 480 };
const VERY_TALL: WindowSize = { width: 320, height: 2160 };
const EVERY_WINDOW = [IPAD_LANDSCAPE, IPAD_PORTRAIT, FOUR_TO_THREE, LANDSCAPE_DESKTOP, VERY_WIDE, VERY_TALL];

const BEDROOM: RoomData = { room: 'bedroom' };
const TOILET: RoomData = { room: 'toilet', from: 'bedroom' };
const KITCHEN: RoomData = { room: 'kitchen', from: 'hall' };

type ClothesPictures = { readonly standing: Picture; readonly sitting: Picture; readonly front: Picture; readonly side: Picture };

const GI: Readonly<Record<Gender, ClothesPictures>> = {
  girl: { standing: GIRL_GI, sitting: GIRL_GI_SITTING, front: GIRL_GI_MOVING_FRONT, side: GIRL_GI_MOVING_SIDE },
  boy: { standing: BOY_GI, sitting: BOY_GI_SITTING, front: BOY_GI_MOVING_FRONT, side: BOY_GI_MOVING_SIDE },
};
const HOME_CLOTHES: Readonly<Record<Gender, Picture>> = { girl: GIRL_HOME_CLOTHES, boy: BOY_HOME_CLOTHES };
const BODIES = [GIRL, GIRL_SITTING, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE, BOY, BOY_SITTING, BOY_MOVING_FRONT, BOY_MOVING_SIDE];
const CLOTHES = [
  ...Object.values(GI).flatMap((pictures) => Object.values(pictures)),
  GIRL_HOME_CLOTHES,
  GIRL_HOME_CLOTHES_SITTING,
  BOY_HOME_CLOTHES,
  BOY_HOME_CLOTHES_SITTING,
];

function player({
  gender = 'girl',
  age = ADULT_AGE,
  kimono = 'blue',
}: { readonly gender?: Gender; readonly age?: number; readonly kimono?: Kimono } = {}): Character {
  return { gender, name: 'Nika', age, belt: 'white', floor: 2, kimono, pet: 'none' };
}

// any method this test does not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

// an object as in Phaser: its origin is the middle, a scale multiplies its own size, and a new texture keeps the scale
function gameObject(shown: Shown, sizes: ReadonlyMap<string, WindowSize>, remove: () => void): object {
  const { displayWidth: startWidth, displayHeight: startHeight } = shown;
  const ownSize = (key: string): WindowSize => sizes.get(key) ?? { width: startWidth, height: startHeight };
  const set = (changes: Partial<Shown>): object => Object.assign(shown, changes) && self;
  const paint = (color: number): object => set({ colors: [...shown.colors, color] });
  const self: object = withFallback(
    Object.assign(shown, {
      setOrigin: (originX = 0.5, originY = originX) => set({ originX, originY }),
      setPosition: (x = 0, y = x) => set({ x, y }),
      setX: (x = 0) => set({ x }),
      setY: (y = 0) => set({ y }),
      setDisplaySize: (displayWidth: number, displayHeight: number) => set({ displayWidth, displayHeight }),
      setScale: (x: number, y = x) => set({ displayWidth: x * ownSize(shown.key).width, displayHeight: y * ownSize(shown.key).height }),
      setDepth: (depth = 0) => set({ depth }),
      setAlpha: (alpha = 1) => set({ alpha }),
      setTint: (tint: number) => set({ tint }),
      clearTint: () => set({ tint: undefined }),
      setFlipX: (flipX: boolean) => set({ flipX }),
      setAngle: (angle = 0) => set({ angle }),
      setCrop: (...crop: unknown[]) => set({ crop: crop.length === 0 ? undefined : crop }),
      setVisible: (visible: boolean) => set({ visible }),
      setInteractive: () => set({ interactive: true }),
      disableInteractive: () => set({ interactive: false }),
      setTexture: (key: string) => {
        const now = ownSize(shown.key);
        const next = ownSize(key);
        return set({ key, displayWidth: (shown.displayWidth * next.width) / now.width, displayHeight: (shown.displayHeight * next.height) / now.height });
      },
      clear: () => set({ colors: [] }),
      lineStyle: (_width: number, color: number) => paint(color),
      fillStyle: paint,
      on: (event: string, handler: Handler, context?: unknown) => shown.listeners.push({ event, handler, context }) && self,
      destroy: remove,
    }),
  );
  return self;
}

// the training screen as Phaser runs it: a restart takes effect after the frame, and gives its data to the screen
function openGame(first: RoomData, player: Character, size: WindowSize = IPAD_LANDSCAPE): Game {
  const scene = new TrainingScene();
  let updateHud = (): void => undefined;
  const urls = new Map<string, string>();
  const sizes = new Map<string, WindowSize>();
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

  const draw = (kind: Shown['kind'], x: number, y: number, { width, height }: WindowSize, key = ''): object => {
    const shown: Shown = {
      kind,
      key,
      x,
      y,
      originX: 0.5,
      originY: 0.5,
      displayWidth: width,
      displayHeight: height,
      depth: 0,
      alpha: 1,
      tint: undefined,
      visible: true,
      interactive: false,
      flipX: false,
      angle: 0,
      crop: undefined,
      colors: [],
      listeners: [],
    };
    objects.push(shown);
    return gameObject(shown, sizes, () => {
      objects = objects.filter((other) => other !== shown);
    });
  };
  const scale = withFallback({
    width: size.width,
    height: size.height,
    on: (event: string, handler: Handler, context?: unknown) => event === 'resize' && resizeListeners.push({ event, handler, context }),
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
        image: (x: number, y: number, key: string) => draw('image', x, y, sizes.get(key) ?? { width: 32, height: 32 }, key),
        circle: (x = 0, y = 0, radius = 128) => draw('circle', x, y, { width: 2 * radius, height: 2 * radius }),
        triangle: (x = 0, y = 0) => draw('triangle', x, y, { width: 1, height: 1 }),
        graphics: () => draw('graphics', 0, 0, { width: 1, height: 1 }),
      }),
      load: withFallback({
        // Phaser never loads a key twice
        svg: (key: string, url: string, raster?: { readonly width?: number; readonly height?: number }) => {
          if (!urls.has(key)) {
            urls.set(key, url);
            sizes.set(key, { width: raster?.width ?? 0, height: raster?.height ?? 0 });
          }
        },
      }),
      input: withFallback({}),
      cache: { audio: { exists: () => false } },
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
  const reopen = (): void => {
    const leaving = sceneListeners.filter(({ event }) => event === 'shutdown');
    sceneListeners = [];
    for (const { handler, context } of leaving) {
      handler.call(context);
    }
    open();
  };
  open();

  const visible = (): readonly Shown[] => objects.filter((shown) => shown.visible && shown.alpha > 0).sort((a, b) => a.depth - b.depth);
  // as in Phaser, only the top object takes a touch, and a hidden one takes none
  const touched = (place: Point): Shown | undefined =>
    visible()
      .filter((shown) => shown.interactive && covers(shown, place))
      .at(-1);
  const fire = (target: Shown | undefined, event: PointerEvent): void => {
    for (const { handler, context } of target?.listeners.filter((listener) => listener.event === event) ?? []) {
      handler.call(context, FINGER, 0, 0, { stopPropagation: () => undefined });
    }
  };
  const button = (name: ButtonName): Shown | undefined => {
    const found = touched(buttonLayout(scale.width, scale.height)[name]);
    expect(found, `a button "${name}" to tap`).toBeDefined();
    return found;
  };

  return {
    shown: visible,
    pictures: (...pictures) =>
      visible().filter(({ kind, key }) => kind === 'image' && pictures.some(({ url }) => url !== '' && urls.get(key) === url)),
    restarts,
    starts,
    window: () => ({ width: scale.width, height: scale.height }),
    run: (ms, frameMs = FRAME_MS) => {
      for (let passed = 0; passed < ms && !isLeft; passed += frameMs) {
        now += frameMs;
        scene.update(now, frameMs);
        updateHud();
        if (restarting) {
          restarting = false;
          reopen();
        }
      }
    },
    tap: (place) => {
      const target = touched(place);
      fire(target, 'pointerdown');
      fire(target, 'pointerup');
      fire(target, 'pointerout');
    },
    press: (name) => fire(button(name), 'pointerdown'),
    lift: (name) => {
      const released = button(name);
      fire(released, 'pointerup');
      fire(released, 'pointerout');
    },
    resize: ({ width, height }) => {
      Object.assign(scale, { width, height });
      for (const { handler, context } of [...resizeListeners]) {
        handler.call(context, { width, height });
      }
    },
    start: (next, changed) => {
      isLeft = false;
      character = changed;
      data = next;
      reopen();
    },
  };
}

function boxOf({ x, y, originX, originY, displayWidth: width, displayHeight: height }: Shown): Box {
  return { x: x - originX * width, y: y - originY * height, width, height };
}

function isInside({ x, y }: Point, box: Box): boolean {
  return x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height;
}

function covers(shown: Shown, place: Point): boolean {
  return shown.kind === 'image' ? isInside(place, boxOf(shown)) : Math.hypot(place.x - shown.x, place.y - shown.y) <= shown.displayWidth / 2;
}

function scaleOf({ width, height }: WindowSize): number {
  return Math.min(width / ROOM_WIDTH, height / ROOM_HEIGHT);
}

function nameOf({ width, height }: WindowSize): string {
  return `${width}x${height}`;
}

function only(game: Game, label: string, ...pictures: readonly Picture[]): Shown {
  const found = game.pictures(...pictures);
  const [shown] = found;
  expect(found, `${label}: one picture of ${pictures.map(({ key }) => key).join(', ')}`).toHaveLength(1);
  if (shown === undefined) {
    throw new Error(`${label}: no picture`);
  }
  return shown;
}

function expectPresent(game: Game, label: string, picture: Picture): void {
  expect(game.pictures(picture).length, `${label}: pictures ${picture.key}`).toBeGreaterThan(0);
}

function bodyOf(game: Game): Shown {
  return only(game, 'the body of the character', ...BODIES);
}

function hold(game: Game, name: ButtonName, ms: number, frameMs = FRAME_MS): void {
  game.press(name);
  game.run(ms, frameMs);
  game.lift(name);
  game.run(FRAME_MS);
}

function walk(game: Game, way: Way): void {
  hold(game, way, LONG_WALK_MS, WALK_FRAME_MS);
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
  game.run(FRAME_MS);
}

// walks until the hand of the thing shows
function walkTo(game: Game, way: Way, part: HandPart): void {
  for (let step = 0; step < 2_000 && !isHandShown(game, part); step += 1) {
    hold(game, way, FRAME_MS);
  }
  expect(isHandShown(game, part), `the hand on the ${part}`).toBe(true);
}

// walks to the door on that side and through it, into the room with this picture
function goThrough(game: Game, way: Way, part: HandPart, landmark: Picture): void {
  walkTo(game, way, part);
  tapHand(game, part);
  game.run(DOOR_TIME_MS);
  expectPresent(game, `the room behind the ${part}`, landmark);
}

function expectClosed(game: Game, label: string): Box {
  expect(game.pictures(WARDROBE_OPEN), `${label}: the open wardrobe`).toEqual([]);
  return boxOf(only(game, label, WARDROBE));
}

function expectOpen(game: Game, label: string): Box {
  expect(game.pictures(WARDROBE), `${label}: the closed wardrobe`).toEqual([]);
  return boxOf(only(game, label, WARDROBE_OPEN));
}

// whole at the right end of the toilet room, clear of everything that is already there
function expectInPlace(game: Game, label: string): void {
  const { width, height } = game.window();
  const where = `${label} in ${nameOf({ width, height })}`;
  const box = expectClosed(game, where);
  const furniture = boxOf(only(game, where, TOILET_FURNITURE));
  const door = boxOf(only(game, where, DOOR));
  const right = box.x + box.width;
  const bottom = box.y + box.height;

  expect(box.width / box.height, `${where}: shape`).toBeCloseTo(150 / 400, 3);
  expect(box.width, `${where}: width`).toBeGreaterThanOrEqual(100 * scaleOf({ width, height }));
  expect(right, `${where}: right edge in the window`).toBeLessThanOrEqual(width + TOLERANCE);
  expect(width - right, `${where}: from the wardrobe to the right end`).toBeLessThan(box.width);
  expect(box.y, `${where}: top, under the place of the clock`).toBeGreaterThanOrEqual(CLOCK_SHARE * height - TOLERANCE);
  expect(bottom, `${where}: bottom on the floor`).toBeGreaterThan((height * FLOOR_TOP) / ROOM_HEIGHT);
  expect(bottom, `${where}: bottom behind the feet of the character`).toBeLessThanOrEqual((height * PERSON_FLOOR_LINE) / ROOM_HEIGHT);
  expect(box.x, `${where}: left edge, clear of the furniture`).toBeGreaterThanOrEqual(furniture.x + furniture.width - TOLERANCE);
  expect(box.x, `${where}: left edge, clear of the door`).toBeGreaterThanOrEqual(door.x + door.width - TOLERANCE);
  const order = game.shown();
  expectPresent(game, where, TOILET_WALLPAPER);
  const walls = game.pictures(TOILET_WALLPAPER).map((wall) => order.indexOf(wall));
  expect(order.indexOf(only(game, where, WARDROBE)), `${where}: in front of the wall`).toBeGreaterThan(Math.max(...walls));
  expect(order.indexOf(only(game, where, WARDROBE)), `${where}: behind the character`).toBeLessThan(order.indexOf(bodyOf(game)));
}

// in the open wardrobe, whole, behind the character
function expectHanging(game: Game, color: number, label: string): void {
  const wardrobe = expectOpen(game, label);
  const kimono = only(game, `${label}: the kimono`, KIMONO);
  const box = boxOf(kimono);
  expect(kimono.tint ?? WHITE, `${label}: color of the kimono`).toBe(color);
  expect(isInside(box, wardrobe), `${label}: the top left of the kimono in the wardrobe`).toBe(true);
  expect(isInside({ x: box.x + box.width, y: box.y + box.height }, wardrobe), `${label}: the bottom right of the kimono in the wardrobe`).toBe(true);
  const order = game.shown();
  expect(order.indexOf(kimono), `${label}: the kimono in front of the wardrobe`).toBeGreaterThan(order.indexOf(only(game, label, WARDROBE_OPEN)));
  expect(order.indexOf(kimono), `${label}: the kimono behind the character`).toBeLessThan(order.indexOf(bodyOf(game)));
}

// these clothes only, over the body, under the hair, in the frame of the body
function expectWears(game: Game, picture: Picture, color: number, label: string, belt: Belt = 'white'): Shown {
  const worn = game.pictures(...CLOTHES);
  expect(
    worn.map((shown) => ({ isRight: game.pictures(picture).includes(shown), tint: shown.tint ?? WHITE })),
    `${label}: only "${picture.key}", in its color`,
  ).toEqual([{ isRight: true, tint: color }]);
  const clothes = only(game, label, picture);
  const body = bodyOf(game);
  const order = game.shown();
  expect(boxOf(clothes), `${label}: the clothes on the body`).toEqual(boxOf(body));
  expect(order.indexOf(clothes), `${label}: the clothes over the body`).toBeGreaterThan(order.indexOf(body));
  expect(order.indexOf(clothes), `${label}: the clothes under the hair`).toBeLessThan(order.indexOf(only(game, label, GIRL_HAIR, BOY_HAIR)));
  const wearsKimono = Object.values(GI).some((pictures) => Object.values(pictures).includes(picture));
  if (!wearsKimono || belt === 'none') {
    expect(game.pictures(WORN_BELT_WHITE, WORN_BELT_GREY_WHITE), `${label}: no belt`).toEqual([]);
  } else {
    const selected = belt === 'white' ? WORN_BELT_WHITE : WORN_BELT_GREY_WHITE;
    const wornBelt = only(game, `${label}: selected belt`, selected);
    expect(game.pictures(WORN_BELT_WHITE, WORN_BELT_GREY_WHITE), `${label}: exactly one belt`).toEqual([wornBelt]);
    expect(boxOf(wornBelt), `${label}: belt in the body frame`).toEqual(boxOf(body));
    expect(wornBelt.flipX, `${label}: belt facing`).toBe(body.flipX);
    expect(wornBelt.angle, `${label}: belt rotation`).toBe(body.angle);
    expect(wornBelt.depth, `${label}: belt depth`).toBe(body.depth);
    expect(wornBelt.tint ?? WHITE, `${label}: belt keeps its own color`).toBe(WHITE);
  }
  return clothes;
}

function expectHomeClothes(game: Game, gender: Gender, label: string): void {
  expectWears(game, HOME_CLOTHES[gender], WHITE, label);
}

// the arms and the legs of a moving person, drawn in its frame
function expectKimonoLimbs(game: Game, color: number, label: string): void {
  const body = bodyOf(game);
  const limbs = game.shown().filter(({ kind, x, y }) => kind === 'graphics' && Math.hypot(x - body.x, y - body.y) <= TOLERANCE);
  expect(limbs, `${label}: drawings behind and in front of the body`).toHaveLength(2);
  for (const { colors } of limbs) {
    expect(colors, `${label}: sleeves and trousers in the color of the kimono`).toContain(color);
    expect(
      colors.filter((own) => HOME_LIMB_COLORS.includes(own)),
      `${label}: colors of the home clothes`,
    ).toEqual([]);
  }
}

// from the toilet room
function putOn(game: Game, gender: Gender, color: number): void {
  walk(game, 'right');
  tapHand(game, 'wardrobe');
  tapHand(game, 'kimono');
  expectWears(game, GI[gender].standing, color, 'after the tap on the kimono');
}

function openDressed(room: RoomData, character: Character): Game {
  return openGame({ ...room, kimonoOn: true }, character);
}

function tapKitchenDoor(game: Game): void {
  const { width } = game.window();
  for (const door of game.pictures(DOOR).map(boxOf).filter(({ x }) => x > width / 2)) {
    for (const share of [0.05, 0.95]) {
      game.tap({ x: door.x + share * door.width, y: door.y + share * door.height });
    }
  }
}

function expectKitchenLocked(game: Game, label: string): void {
  walk(game, 'right');
  expect(isHandShown(game, 'door'), `${label}: the hand on the door`).toBe(true);
  tapHand(game, 'door');
  tapKitchenDoor(game);
  game.run(2 * DOOR_TIME_MS);

  expect(
    game.restarts.map((data) => data?.room).filter((room) => room === 'corridor'),
    `${label}: corridors opened`,
  ).toEqual([]);
  only(game, `${label}: the room after the taps`, KITCHEN_WALLPAPER);
  expect(game.pictures(DOOR_OPEN), `${label}: open doors`).toEqual([]);
  expect(isHandShown(game, 'door'), `${label}: the hand on the door after the taps`).toBe(true);
}

// each hand whole in the window, on the wardrobe, and apart from every other hand and button
function expectHandsApart(game: Game): void {
  const { width, height } = game.window();
  const scale = scaleOf({ width, height });
  const wardrobe = expectOpen(game, nameOf({ width, height }));
  const parts: readonly HandPart[] = ['wardrobe', 'kimono'];
  const others: readonly (ButtonPlace & { readonly name: string })[] = [
    ...([...parts, 'leftDoor'] as const).map((part) => ({ name: part, ...handPlace(part, width, height) })),
    ...Object.entries(buttonLayout(width, height)).map(([name, place]) => ({ name, ...place })),
  ];
  for (const part of parts) {
    const label = `${nameOf({ width, height })}, hand of the ${part}`;
    const { x, y, radius } = handPlace(part, width, height);
    expect(Math.abs(radius - HAND_RADIUS * Math.min(scale, 1)), `${label}: radius`).toBeLessThanOrEqual(TOLERANCE);
    expect(isHandShown(game, part), `${label}: shown`).toBe(true);
    expect(isInside({ x, y }, wardrobe), `${label}: on the wardrobe`).toBe(true);
    expect(Math.min(x - radius, y - radius), `${label}: left and top edge`).toBeGreaterThanOrEqual(0);
    expect(x + radius, `${label}: right edge`).toBeLessThanOrEqual(width);
    expect(y + radius, `${label}: bottom edge`).toBeLessThanOrEqual(height);
    for (const other of others.filter(({ name }) => name !== part)) {
      expect(Math.hypot(x - other.x, y - other.y), `${label}: clear of "${other.name}"`).toBeGreaterThanOrEqual(radius + other.radius);
    }
  }
  expect(covers(only(game, 'the kimono', KIMONO), handPlace('kimono', width, height)), 'the hand on the kimono').toBe(true);
}

describe('the wardrobe', () => {
  it('stands closed and whole at the right end of the toilet room (AC1)', () => {
    expectInPlace(openGame(TOILET, player()), 'the toilet room');
  });

  it('stands there in every window shape and after each of several resizes (AC1)', () => {
    const resized = openGame(TOILET, player(), { width: 0, height: 0 });
    for (const size of EVERY_WINDOW) {
      expectInPlace(openGame(TOILET, player(), size), 'the toilet room');
      resized.resize(size);
      expectInPlace(resized, 'after a resize');
    }
  });

  it('opens on a tap on its hand, and closes on the next tap (AC2)', () => {
    const game = openGame(TOILET, player());
    walk(game, 'right');
    expect(isHandShown(game, 'wardrobe'), 'the hand in front of the wardrobe').toBe(true);

    const closed = expectClosed(game, 'before the first tap');
    tapHand(game, 'wardrobe');
    expect(expectOpen(game, 'after the first tap'), 'place of the open wardrobe').toEqual(closed);
    tapHand(game, 'wardrobe');
    expect(expectClosed(game, 'after the second tap'), 'place of the closed wardrobe').toEqual(closed);
  });

  it('shows its hand in each step of a walk only while a child or a grown-up is at it, and takes no tap from far away (AC2)', () => {
    for (const age of [CHILD_AGE, ADULT_AGE]) {
      const game = openGame(TOILET, player({ age }));
      const steps = { away: 0, at: 0 };
      tapHand(game, 'wardrobe');
      const wardrobe = expectClosed(game, `age ${age}, after a tap from far away`);
      const { width, height } = game.window();
      const hand = handPlace('wardrobe', width, height);
      expect(isInside(hand, wardrobe), `age ${age}: the hand stays on the wardrobe`).toBe(true);

      for (let step = 0; step < 400; step += 1) {
        const body = boxOf(bodyOf(game));
        const away = Math.abs(body.x + body.width / 2 - hand.x);
        const reach = HAND_REACH * scaleOf(game.window());
        if (Math.abs(away - reach) > TOLERANCE) {
          expect(isHandShown(game, 'wardrobe'), `age ${age}, character ${away} from the wardrobe hand: the hand`).toBe(away < reach);
          steps[away < reach ? 'at' : 'away'] += 1;
        }
        hold(game, 'right', STEP_MS, STEP_MS);
      }
      expect(Math.min(steps.away, steps.at), `age ${age}: steps away and at the wardrobe`).toBeGreaterThan(0);
    }
  });

  it('holds the kimono in the chosen color, only while it is open (AC3)', () => {
    for (const [kimono, color] of [
      ['blue', BLUE],
      ['red', RED],
    ] as const) {
      const game = openGame(TOILET, player({ kimono }));
      walk(game, 'right');
      expect(game.pictures(KIMONO), `${kimono}: a kimono on the closed wardrobe`).toEqual([]);

      tapHand(game, 'wardrobe');
      expectHanging(game, color, kimono);

      tapHand(game, 'wardrobe');
      expectClosed(game, kimono);
      expect(game.pictures(KIMONO), `${kimono}: a kimono on the wardrobe closed again`).toEqual([]);
    }
  });

  it('holds a white kimono for a player with no kimono (AC3)', () => {
    const game = openGame(TOILET, player({ kimono: 'none' }));
    walk(game, 'right');

    tapHand(game, 'wardrobe');

    expectHanging(game, WHITE, 'no kimono');
  });

  it('has its hand and the hand of the kimono whole, on their things and clear of each other and of the buttons (AC9)', () => {
    const game = openGame(TOILET, player());
    walk(game, 'right');

    tapHand(game, 'wardrobe');

    expectHandsApart(game);
  });

  it('has both hands in place in every window shape and each time the window turns (AC9)', () => {
    const resized = openGame(TOILET, player());
    walk(resized, 'right');
    tapHand(resized, 'wardrobe');
    for (const size of EVERY_WINDOW) {
      const game = openGame(TOILET, player({ age: CHILD_AGE }), size);
      walk(game, 'right');
      tapHand(game, 'wardrobe');
      expectHandsApart(game);

      resized.resize(size);
      walk(resized, 'right');
      expectHandsApart(resized);
    }
  });
});

describe('the kimono from the wardrobe', () => {
  it('dresses a girl and a boy on a tap, in its color and with no belt, and hangs in the wardrobe again after the next tap (AC4)', () => {
    for (const [gender, kimono, color] of [
      ['girl', 'blue', BLUE],
      ['boy', 'red', RED],
    ] as const) {
      const game = openGame(TOILET, player({ gender, kimono }));
      walk(game, 'right');
      tapHand(game, 'wardrobe');
      expect(isHandShown(game, 'kimono'), `${gender}: the hand on the kimono`).toBe(true);
      expectHomeClothes(game, gender, `${gender} before the tap`);

      tapHand(game, 'kimono');
      expectWears(game, GI[gender].standing, color, `${gender} after the tap`);
      expect(game.pictures(KIMONO), `${gender}: a kimono in the wardrobe after the tap`).toEqual([]);

      tapHand(game, 'kimono');
      expectHomeClothes(game, gender, `${gender} after the next tap`);
      expectHanging(game, color, `${gender} after the next tap`);
      tapHand(game, 'kimono');
      expectWears(game, GI[gender].standing, color, `${gender} after dressing again`);
    }
  });

  it('stays on while the wardrobe closes and opens, and only then comes off on its hand (AC4)', () => {
    const game = openGame(TOILET, player({ kimono: 'none' }));
    putOn(game, 'girl', WHITE);

    tapHand(game, 'wardrobe');
    expectClosed(game, 'closed with the kimono on');
    tapHand(game, 'kimono');
    expectWears(game, GIRL_GI, WHITE, 'after a tap on the closed wardrobe');

    tapHand(game, 'wardrobe');
    expectOpen(game, 'opened again');
    expect(game.pictures(KIMONO), 'a second kimono in the wardrobe').toEqual([]);
    tapHand(game, 'kimono');
    expectHomeClothes(game, 'girl', 'after a tap in the open wardrobe');
    expectHanging(game, WHITE, 'after a tap in the open wardrobe');
  });

  it('shows on a girl and a boy that stand, walk to both sides, jump and sit, with sleeves and trousers in its color (AC5)', () => {
    for (const [gender, kimono, color] of [
      ['girl', 'orange', ORANGE],
      ['boy', 'green', GREEN],
    ] as const) {
      const gi = GI[gender];
      const game = openDressed({ room: 'hall', from: 'bedroom' }, player({ gender, kimono }));
      expectWears(game, gi.standing, color, `${gender} standing`);

      for (const way of ['right', 'left'] as const) {
        game.press(way);
        game.run(SHORT_MS);
        const label = `${gender} walking to the ${way}`;
        expect(expectWears(game, gi.side, color, label).flipX, `${label}: turned to the left`).toBe(way === 'left');
        expectKimonoLimbs(game, color, label);
        game.lift(way);
        game.run(FRAME_MS);
      }

      hold(game, 'up', IN_AIR_MS);
      expectWears(game, gi.front, color, `${gender} in the air`);
      expectKimonoLimbs(game, color, `${gender} in the air`);
      game.run(JUMP_MS);
      expectWears(game, gi.standing, color, `${gender} after the jump`);

      walkTo(game, 'right', 'sofa');
      tapHand(game, 'sofa');
      only(game, 'the room of the sofa', SOFA);
      expectWears(game, gi.sitting, color, `${gender} on the sofa`);
      tapHand(game, 'sofa');
      expectWears(game, gi.standing, color, `${gender} after the sofa`);
    }
  });

  it('is under the blanket while a child lies in the bed, and shows again after it (AC5)', () => {
    const game = openDressed(BEDROOM, player({ gender: 'boy', age: CHILD_AGE }));
    walkTo(game, 'left', 'bed');
    expectWears(game, BOY_GI, BLUE, 'before the bed');

    tapHand(game, 'bed');

    const clothes = only(game, 'in the bed', BOY_GI);
    expect(clothes.crop, 'the part of the kimono that shows').toBeDefined();
    expect(clothes.crop, 'the kimono cut off where the body is').toEqual(bodyOf(game).crop);
    expect(only(game, 'belt under the blanket', WORN_BELT_WHITE).crop, 'belt cropped with the covered body').toEqual(bodyOf(game).crop);
    expect(game.pictures(BOY_HOME_CLOTHES), 'home clothes in the bed').toEqual([]);
    tapHand(game, 'bed');
    expect(expectWears(game, BOY_GI, BLUE, 'after the bed').crop, 'the cut after the bed').toBeUndefined();
    expect(only(game, 'belt after the bed', WORN_BELT_WHITE).crop).toBeUndefined();
  });

  it('stays on from the toilet room to the kitchen, also with a thing in the hand (AC6)', () => {
    const game = openGame({ ...TOILET, carried: 'plate' }, player({ gender: 'boy' }));
    putOn(game, 'boy', BLUE);

    goThrough(game, 'left', 'leftDoor', BEDSIDE_TABLE);
    expectWears(game, BOY_GI, BLUE, "in the player's room");
    goThrough(game, 'right', 'door', SOFA);
    expectWears(game, BOY_GI, BLUE, 'in the hall');
    goThrough(game, 'right', 'door', KITCHEN_WALLPAPER);
    expectWears(game, BOY_GI, BLUE, 'in the kitchen');
    only(game, 'the plate in the hand', PLATE);
  });

  it('is back in the wardrobe, in the new color, after the character settings (AC6)', () => {
    const game = openDressed(TOILET, player());
    expectWears(game, GIRL_GI, BLUE, 'before the settings');

    const { width, height } = game.window();
    game.tap(buttonLayout(width, height).settings);
    expect(game.starts, 'screens opened').toEqual([CHARACTER_SETUP_KEY]);
    game.start(BEDROOM, player({ kimono: 'red' }));

    expectHomeClothes(game, 'girl', 'after the settings');
    goThrough(game, 'left', 'toiletDoor', TOILET_WALLPAPER);
    walk(game, 'right');
    tapHand(game, 'wardrobe');
    expectHanging(game, RED, 'after the settings');
    expectHomeClothes(game, 'girl', 'at the wardrobe');
  });
});

afterEach(() => vi.unstubAllGlobals());

describe('selected belt with the wardrobe kimono (TECH-142)', () => {
  it('shows the default white belt immediately after dressing and during ordinary walking', () => {
    const character = completeCharacter(withDefaultAnswers({ gender: 'girl', name: 'Nika', pet: 'none' }));
    assert(character !== undefined);
    expect(character.belt).toBe('white');
    expect(character.kimono).toBe('black');
    const game = openGame(TOILET, character);
    walk(game, 'right');
    tapHand(game, 'wardrobe');
    tapHand(game, 'kimono');
    expect(only(game, 'the default black kimono after dressing', GIRL_GI).tint).toBe(0x2a2a2a);
    const beltAfterDressing = game.pictures(WORN_BELT_WHITE);
    game.press('left');
    game.run(SHORT_MS);
    only(game, 'ordinary walking in the default black kimono', GIRL_GI_MOVING_SIDE);
    expect(beltAfterDressing, 'the default white belt immediately after dressing').toHaveLength(1);
    only(game, 'default belt during ordinary walking', WORN_BELT_WHITE);
    game.lift('left');
  });

  it('restores a saved grey-white belt for the youngest boy with the white no-kimono fallback', () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key) ?? null, setItem: (key: string, value: string) => storage.set(key, value) });
    saveCharacterDraft({ ...player({ gender: 'boy', age: CHILD_AGE, kimono: 'none' }), belt: 'grey-white' });
    const character = completeCharacter(withDefaultAnswers(loadCharacterDraft()));
    assert(character !== undefined);
    expect(character.belt).toBe('grey-white');
    const game = openGame(TOILET, character);
    walk(game, 'right');
    tapHand(game, 'wardrobe');
    tapHand(game, 'kimono');
    expectWears(game, BOY_GI, WHITE, 'saved belt after dressing', 'grey-white');
    game.press('left');
    game.run(SHORT_MS);
    expectWears(game, BOY_GI_MOVING_SIDE, WHITE, 'saved belt while walking', 'grey-white');
    game.lift('left');
  });

  it('keeps an explicit no-belt kimono beltless without hiding a selected white belt', () => {
    for (const belt of ['none', 'white'] as const) {
      const game = openGame(TOILET, { ...player(), belt });
      walk(game, 'right');
      tapHand(game, 'wardrobe');
      tapHand(game, 'kimono');
      expectWears(game, GIRL_GI, BLUE, `choice ${belt}`, belt);
      game.press('left');
      game.run(SHORT_MS);
      expectWears(game, GIRL_GI_MOVING_SIDE, BLUE, `walking with choice ${belt}`, belt);
      game.lift('left');
    }
  });

  it('keeps no-belt valid at age 50 with no chosen kimono and still permits the flat exit', () => {
    const character = { ...player({ gender: 'boy', age: 50, kimono: 'none' }), belt: 'none' } satisfies Character;
    const game = openGame(TOILET, character);
    walk(game, 'right');
    tapHand(game, 'wardrobe');
    tapHand(game, 'kimono');
    expectWears(game, BOY_GI, WHITE, 'no-belt fallback kimono', 'none');
    goThrough(game, 'left', 'leftDoor', BEDSIDE_TABLE);
    goThrough(game, 'right', 'door', SOFA);
    goThrough(game, 'right', 'door', KITCHEN_WALLPAPER);
    goThrough(game, 'right', 'door', CORRIDOR_WALLPAPER);
    expectWears(game, BOY_GI, WHITE, 'no-belt outfit outside the flat', 'none');
    const selected = openDressed(TOILET, { ...character, belt: 'grey-white' });
    expectWears(selected, BOY_GI, WHITE, 'grey-white control for the same fallback outfit', 'grey-white');
  });

  it('keeps the selected grey-white belt in every gameplay room with a carried plate', () => {
    const rooms: readonly NonNullable<RoomData['room']>[] = ['bedroom', 'hall', 'kitchen', 'toilet', 'mcdonalds', 'corridor', 'lift', 'ground', ...METRO_ROOMS, 'club', 'school98'];
    const counts = rooms.map((room) => {
      const game = openDressed({ room, carried: 'plate' }, { ...player(), belt: 'grey-white' });
      game.run(FRAME_MS);
      expect(game.pictures(...Object.values(GI.girl)).length, `${room}: worn kimono`).toBeGreaterThan(0);
      only(game, `${room}: carried plate`, PLATE);
      return { room, belts: game.pictures(WORN_BELT_GREY_WHITE).length, otherBelts: game.pictures(WORN_BELT_WHITE).length };
    });
    expect(counts, 'one selected belt in every scene, without an active lesson').toEqual(rooms.map((room) => ({ room, belts: 1, otherBelts: 0 })));
  });

  it('keeps the belt in the moving body frame across age limits and window rotation', () => {
    for (const gender of ['girl', 'boy'] as const) {
      for (const age of [3, 18, 50]) {
        const game = openDressed({ room: 'hall' }, { ...player({ gender, age }), belt: 'grey-white' });
        for (const size of [IPAD_PORTRAIT, LANDSCAPE_DESKTOP]) {
          game.resize(size);
          for (const way of ['left', 'right'] as const) {
            game.press(way);
            game.run(SHORT_MS);
            expectWears(game, GI[gender].side, BLUE, `${gender} ${age} ${way} ${nameOf(size)}`, 'grey-white');
            game.lift(way);
          }
        }
      }
    }
  });

  it('crops the selected belt with bath foam and restores it after getting up', () => {
    const game = openDressed(TOILET, { ...player(), belt: 'grey-white' });
    walkTo(game, 'right', 'bath');
    expectWears(game, GIRL_GI, BLUE, 'before the bath', 'grey-white');
    tapHand(game, 'bath');
    const body = bodyOf(game);
    expect(body.crop, 'foam covers the body below its head').toBeDefined();
    expect(only(game, 'belt in the bath', WORN_BELT_GREY_WHITE).crop).toEqual(body.crop);
    tapHand(game, 'bath');
    expectWears(game, GIRL_GI, BLUE, 'after the bath', 'grey-white');
    expect(only(game, 'belt after the bath', WORN_BELT_GREY_WHITE).crop).toBeUndefined();
  });

  it('keeps both belt textures untinted across every kimono color and the white fallback', () => {
    for (const { key: kimono, hex } of [...KIMONO_COLORS, { key: 'none', hex: WHITE }] as const) {
      for (const [belt, texture] of [['white', WORN_BELT_WHITE], ['grey-white', WORN_BELT_GREY_WHITE]] as const) {
        const game = openDressed(TOILET, { ...player({ kimono }), belt });
        only(game, `${kimono}: worn kimono`, GIRL_GI);
        expectWears(game, GIRL_GI, hex, `${belt} on ${kimono}`, belt);
        expect(only(game, `${belt} on ${kimono}`, texture).tint ?? WHITE).toBe(WHITE);
      }
    }
  });
});

describe('the door from the kitchen to the corridor', () => {
  it('does not open without the kimono on, on a tap on its hand or on the door, and the other door opens (AC7)', () => {
    const game = openGame(KITCHEN, player());

    expectKitchenLocked(game, 'in home clothes');

    goThrough(game, 'left', 'leftDoor', SOFA);
  });

  it('does not open while the character only carries a thing (AC7)', () => {
    const game = openGame({ ...KITCHEN, carried: 'plate' }, player());
    only(game, 'the plate in the hand', PLATE);

    expectKitchenLocked(game, 'with a plate in the hand');
  });

  it('opens with the kimono on, and the character rides the lift down and up and comes back to the kitchen (AC8)', () => {
    const character = player();
    const game = openGame(BEDROOM, character);
    const rideMs = character.floor * FLOOR_MS + 2 * DOOR_TIME_MS;
    const expectKimono = (label: string): unknown => expectWears(game, GIRL_GI, BLUE, label);
    goThrough(game, 'left', 'toiletDoor', TOILET_WALLPAPER);
    putOn(game, 'girl', BLUE);
    goThrough(game, 'left', 'leftDoor', BEDSIDE_TABLE);
    goThrough(game, 'right', 'door', SOFA);
    goThrough(game, 'right', 'door', KITCHEN_WALLPAPER);

    goThrough(game, 'right', 'door', CORRIDOR_WALLPAPER);
    expectKimono('in the corridor');
    goThrough(game, 'right', 'door', LIFT_WALLPAPER);
    expectKimono('in the lift');
    game.run(rideMs);
    expectPresent(game, 'the ground floor', CORRIDOR_WALLPAPER);
    expect(game.pictures(DOOR), 'doors beside the lift on the ground floor').toEqual([]);
    expectKimono('on the ground floor');

    goThrough(game, 'right', 'door', LIFT_WALLPAPER);
    game.run(rideMs);
    expectPresent(game, 'the corridor after the ride up', CORRIDOR_WALLPAPER);
    goThrough(game, 'left', 'leftDoor', KITCHEN_WALLPAPER);
    expectKimono('back in the kitchen');
  });

  it('is locked again after the character put the kimono back (AC8)', () => {
    const game = openGame(TOILET, player());
    putOn(game, 'girl', BLUE);
    tapHand(game, 'kimono');
    expectHomeClothes(game, 'girl', 'after the kimono is back');
    goThrough(game, 'left', 'leftDoor', BEDSIDE_TABLE);
    goThrough(game, 'right', 'door', SOFA);
    goThrough(game, 'right', 'door', KITCHEN_WALLPAPER);

    expectKitchenLocked(game, 'after the kimono is back');
  });
});

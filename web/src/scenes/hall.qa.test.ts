import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  BED,
  BED_BOY,
  BED_GIRL,
  BEDSIDE_TABLE,
  DOOR,
  DOOR_OPEN,
  EMBLEM,
  HALL_WALLPAPER,
  KITCHEN_FLOOR,
  KITCHEN_FURNITURE,
  KITCHEN_WALLPAPER,
  PET_CAT,
  PET_CAT_SITTING,
  PET_DOG,
  PET_DOG_SITTING,
  PET_RABBIT,
  ROOM_FLOOR,
  ROOM_WALLPAPER,
  ROOM_WALLPAPER_BLUE,
  SOFA,
  TOILET_DOOR,
} from '../assets';
import type { Character, Pet } from '../character';
import { CharacterSetupScene } from './character-setup';
import { type ButtonName, buttonLayout, type RoomName, TrainingScene } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class {},
}));

const CHARACTER_KEY = 'character';
const ROOM_WIDTH = 800;
const ROOM_HEIGHT = 600;
const FLOOR_TOP = 420;
// in the 400x400 frame of a person the drawing is 240 wide
const DRAWN_WIDTH_SHARE = 240 / 400;
const TOLERANCE = 0.5;
const FRAME_MS = 16;
const FINGER = { id: 1, pointerId: 11 };

// longer than a walk through the widest window, in frames that keep the test fast
const LONG_WALK_MS = 30_000;
const LONG_FRAME_MS = 50;
const JUMP_MS = 2_000;

const BED_RIGHT = 735;
const FURNITURE_FLOOR_LINE = 550;
const PERSON_FLOOR_LINE = 580;
// the character comes out this far from the left edge of the window: the door ends at 160
const BESIDE_LEFT_DOOR = 170;
const SOFA_WIDTH = 440;
const SOFA_HEIGHT = 230;
const PET_SIZE = 170;
const RASTER_SCALE = 2;

const CHILD_AGE = 3;
const ADULT_AGE = 30;
const OLDEST_AGE = 50;

const TRAINING_KEY = 'training';
const DRAFT_KEY = 'gladius.character';
// the screen speaks Georgian on a first launch
const READY = 'მზადაა';

type WindowSize = { readonly width: number; readonly height: number };
type Point = { readonly x: number; readonly y: number };
type Box = { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
type Picture = { readonly key: string; readonly url: string };
type Texture = { readonly url: string; readonly width: number; readonly height: number };
type RoomData = { readonly room?: RoomName; readonly from?: RoomName };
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
  tint: number | undefined;
  visible: boolean;
  interactive: boolean;
  readonly listeners: Listener[];
};

type Game = {
  // what the player sees, back to front
  readonly shown: () => readonly Shown[];
  readonly texts: () => number;
  readonly restarts: readonly (RoomData | undefined)[];
  readonly textureOf: (shown: Shown) => Texture | undefined;
  readonly pictures: (picture: Picture) => readonly Shown[];
  readonly person: () => readonly Shown[];
  readonly window: () => WindowSize;
  readonly run: (ms: number, frameMs?: number) => void;
  readonly tap: (place: Point) => void;
  readonly hold: (name: ButtonName, ms: number, frameMs?: number) => void;
  readonly resize: (size: WindowSize) => void;
  // another screen starts this one
  readonly start: (data: RoomData | undefined) => void;
};

const IPAD_LANDSCAPE: WindowSize = { width: 1180, height: 820 };
const IPAD_PORTRAIT: WindowSize = { width: 820, height: 1180 };
const FOUR_TO_THREE: WindowSize = { width: 1024, height: 768 };
const VERY_WIDE: WindowSize = { width: 3840, height: 480 };
const VERY_TALL: WindowSize = { width: 320, height: 2160 };
const WIDE: WindowSize = { width: 2400, height: 800 };
const NO_SIZE: WindowSize = { width: 0, height: 0 };
const EVERY_WINDOW = [IPAD_LANDSCAPE, IPAD_PORTRAIT, FOUR_TO_THREE, VERY_WIDE, VERY_TALL, WIDE];

const HALL: RoomData = { room: 'hall' };
const KITCHEN: RoomData = { room: 'kitchen', from: 'hall' };
const PLAYERS_ROOM: RoomData = { room: 'bedroom' };

const PETS_ON_SOFA: readonly { readonly pet: Exclude<Pet, 'none'>; readonly picture: Picture }[] = [
  { pet: 'cat', picture: PET_CAT_SITTING },
  { pet: 'dog', picture: PET_DOG_SITTING },
  { pet: 'rabbit', picture: PET_RABBIT },
];

const ROOM_URLS: ReadonlySet<string> = new Set(
  [
    ROOM_WALLPAPER,
    ROOM_WALLPAPER_BLUE,
    HALL_WALLPAPER,
    KITCHEN_WALLPAPER,
    KITCHEN_FLOOR,
    KITCHEN_FURNITURE,
    ROOM_FLOOR,
    BEDSIDE_TABLE,
    BED,
    BED_BOY,
    BED_GIRL,
    EMBLEM,
    SOFA,
    PET_CAT_SITTING,
    PET_DOG_SITTING,
    PET_RABBIT,
    DOOR,
    DOOR_OPEN,
    TOILET_DOOR,
  ].map(({ url }) => url),
);

function player({ age = ADULT_AGE, pet = 'none' }: { readonly age?: number; readonly pet?: Pet } = {}): Character {
  const answers = { gender: 'girl', name: 'Nika', age, belt: 'white', floor: 1, kimono: 'white' } as const;
  return pet === 'none' ? { ...answers, pet } : { ...answers, pet, petName: 'Мурка' };
}

// any method this test does not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

// a picture or a shape as in Phaser: its origin is the middle, a scale multiplies its own size, and a new texture keeps the scale
function gameObject(shown: Shown, textures: ReadonlyMap<string, Texture>): object {
  const { displayWidth: ownWidth, displayHeight: ownHeight } = shown;
  const set = (changes: Partial<Shown>): object => Object.assign(shown, changes) && self;
  const self: object = withFallback(
    Object.assign(shown, {
      setOrigin: (originX = 0.5, originY = originX) => set({ originX, originY }),
      setPosition: (x = 0, y = x) => set({ x, y }),
      setDisplaySize: (displayWidth: number, displayHeight: number) => set({ displayWidth, displayHeight }),
      setScale: (x: number, y = x) => set({ displayWidth: x * ownWidth, displayHeight: y * ownHeight }),
      setRadius: (radius: number) => set({ displayWidth: 2 * radius, displayHeight: 2 * radius }),
      setDepth: (depth: number) => set({ depth }),
      setTint: (tint: number) => set({ tint }),
      setVisible: (visible: boolean) => set({ visible }),
      setInteractive: () => set({ interactive: true }),
      disableInteractive: () => set({ interactive: false }),
      setTexture: (key: string) => {
        const { width = 1, height = 1 } = textures.get(shown.key) ?? {};
        const next = textures.get(key) ?? { width: 1, height: 1 };
        return set({ key, displayWidth: (shown.displayWidth * next.width) / width, displayHeight: (shown.displayHeight * next.height) / height });
      },
      on: (event: string, handler: Handler, context?: unknown) => shown.listeners.push({ event, handler, context }) && self,
    }),
  );
  return self;
}

// the training screen as Phaser runs it: a restart takes effect after the frame, gives its data to the screen, and no data means the old data
function openGame(character: Character, size: WindowSize, first: RoomData = {}): Game {
  const scene = new TrainingScene();
  // the setup screen has loaded its small pet pictures before, and Phaser never loads a key twice
  const textures = new Map<string, Texture>([PET_CAT, PET_DOG, PET_RABBIT].map(({ key, url }) => [key, { url, width: 200, height: 200 }]));
  const restarts: (RoomData | undefined)[] = [];
  let data = first;
  let restarting = false;
  let objects: Shown[] = [];
  let resizeListeners: Listener[] = [];
  let sceneListeners: Listener[] = [];
  let texts = 0;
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
    texts = 0;
    Object.assign(scene, {
      scale,
      events: withFallback({ on: listen, once: listen }),
      add: withFallback({
        image: (x: number, y: number, key: string) => draw('image', x, y, 0, key),
        circle: (x = 0, y = 0, radius = 128) => draw('circle', x, y, 2 * radius),
        triangle: (x = 0, y = 0) => draw('triangle', x, y, 1),
        graphics: () => draw('graphics', 0, 0, 1),
        text: () => {
          texts += 1;
          return withFallback({});
        },
      }),
      load: withFallback({
        svg: (key: string, url: string, raster?: { readonly width?: number; readonly height?: number }) =>
          textures.set(key, textures.get(key) ?? { url, width: raster?.width ?? 0, height: raster?.height ?? 0 }),
      }),
      input: withFallback({}),
      scene: withFallback({
        restart: (next?: RoomData) => {
          restarts.push(next);
          data = next ?? data;
          restarting = true;
        },
      }),
      registry: { get: (key: string) => (key === CHARACTER_KEY ? character : undefined), has: (key: string) => key === CHARACTER_KEY },
    });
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

  const visible = (): readonly Shown[] => objects.filter((shown) => shown.visible).sort((a, b) => a.depth - b.depth);
  const run = (ms: number, frameMs = FRAME_MS): void => {
    for (let passed = 0; passed < ms; passed += frameMs) {
      now += frameMs;
      scene.update(now, frameMs);
      if (restarting) {
        restarting = false;
        reopen();
      }
    }
  };
  // as in Phaser, a hidden object takes no touch
  const touched = ({ x, y }: Point): Shown | undefined =>
    visible()
      .filter((shown) => shown.interactive && Math.hypot(x - shown.x, y - shown.y) <= shown.displayWidth / 2)
      .at(-1);
  const fire = (target: Shown | undefined, event: 'pointerdown' | 'pointerup' | 'pointerout'): void => {
    for (const { handler, context } of target?.listeners.filter((listener) => listener.event === event) ?? []) {
      handler.call(context, FINGER, 0, 0, { stopPropagation: () => undefined });
    }
  };

  return {
    shown: visible,
    texts: () => texts,
    restarts,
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
    start: (next) => {
      data = next ?? data;
      reopen();
    },
  };
}

function boxOf({ x, y, originX, originY, displayWidth, displayHeight }: Shown): Box {
  return { left: x - originX * displayWidth, top: y - originY * displayHeight, width: displayWidth, height: displayHeight };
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

function scaleOf({ width, height }: WindowSize): number {
  return Math.min(width / ROOM_WIDTH, height / ROOM_HEIGHT);
}

function expectNear(actual: number, expected: number, label: string): void {
  expect(Math.abs(actual - expected), `${label}: ${actual} against ${expected}`).toBeLessThanOrEqual(TOLERANCE);
}

function only(game: Game, picture: Picture, label: string): Box {
  const found = game.pictures(picture);
  const [shown] = found;
  expect(found, `${label}: one picture`).toHaveLength(1);
  if (shown === undefined) {
    throw new Error(`${label}: no picture`);
  }
  return boxOf(shown);
}

function expectHallInPlace(game: Game): void {
  const { width, height } = game.window();
  const where = `${width}x${height}`;
  const wallpaper = only(game, HALL_WALLPAPER, `blue wallpaper in ${where}`);
  const floor = only(game, ROOM_FLOOR, `wooden floor in ${where}`);
  const sofa = only(game, SOFA, `sofa in ${where}`);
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
  expectNear(sofa.width, SOFA_WIDTH * scale, `${where}: width of the sofa`);
  expectNear(sofa.height, SOFA_HEIGHT * scale, `${where}: height of the sofa`);
  expectNear(sofa.left + sofa.width / 2, width / 2, `${where}: the sofa in the middle`);
  expectNear(sofa.top + sofa.height, (height * FURNITURE_FLOOR_LINE) / ROOM_HEIGHT, `${where}: the sofa on the floor`);

  const order = [HALL_WALLPAPER, ROOM_FLOOR, SOFA].map((picture) => game.shown().findIndex((shown) => game.pictures(picture).includes(shown)));
  expect(order, `${where}: wallpaper, floor and sofa back to front`).toEqual([...order].sort((a, b) => a - b));
  expect(order.at(-1), `${where}: the sofa behind the character`).toBeLessThan(game.shown().findIndex((shown) => game.person().includes(shown)));
}

function expectPetOnSofa(game: Game, picture: Picture, label: string): void {
  const { width, height } = game.window();
  const where = `${label} in ${width}x${height}`;
  const pet = only(game, picture, where);
  const sofa = only(game, SOFA, `sofa in ${width}x${height}`);
  const scale = scaleOf({ width, height });

  expectNear(pet.width, PET_SIZE * scale, `${where}: width`);
  expectNear(pet.height, PET_SIZE * scale, `${where}: height`);
  expectNear(pet.left + pet.width / 2, sofa.left + sofa.width / 2, `${where}: in the middle of the sofa`);
  expect(pet.top + pet.height, `${where}: down to the seat`).toBeGreaterThan(sofa.top + 0.4 * sofa.height);
  expect(pet.top + pet.height, `${where}: above the floor`).toBeLessThan(sofa.top + 0.95 * sofa.height);
  const order = game.shown();
  const petAt = order.findIndex((shown) => game.pictures(picture).includes(shown));
  expect(petAt, `${where}: in front of the sofa`).toBeGreaterThan(order.findIndex((shown) => game.pictures(SOFA).includes(shown)));
  expect(petAt, `${where}: behind the character`).toBeLessThan(order.findIndex((shown) => game.person().includes(shown)));
}

function lookOf(game: Game): unknown[] {
  return game.person().map((shown) => ({ url: game.textureOf(shown)?.url, tint: shown.tint, width: shown.displayWidth, height: shown.displayHeight }));
}

function expectAt(game: Game, leftEdge: number, label: string): void {
  const { width, height } = game.window();
  const { left, right, feet } = personOf(game);
  expectNear(left, leftEdge, `${label} in ${width}x${height}: left edge of the character`);
  expect(right, `${label} in ${width}x${height}: right edge of the character`).toBeLessThanOrEqual(width + TOLERANCE);
  expectNear(feet, (height * PERSON_FLOOR_LINE) / ROOM_HEIGHT, `${label} in ${width}x${height}: feet of the character`);
}

function expectBesideLeftDoor(game: Game, label: string): void {
  expectAt(game, BESIDE_LEFT_DOOR * scaleOf(game.window()), label);
}

// opens the setup screen with every answer saved on the device, and taps "Готово"
function tapReady(): readonly { readonly key: string; readonly data: RoomData | undefined }[] {
  const starts: { readonly key: string; readonly data: RoomData | undefined }[] = [];
  const boxes: { readonly x: number; readonly y: number; readonly taps: Handler[] }[] = [];
  const texts: { readonly x: number; readonly y: number; readonly text: string }[] = [];
  const events = withFallback({});
  const scene = new CharacterSetupScene();
  Object.assign(scene, {
    add: withFallback({
      rectangle: (x: number, y: number) => {
        const box = { x, y, taps: [] as Handler[] };
        boxes.push(box);
        const self: object = withFallback({
          ...box,
          on: (event: string, handler: Handler) => (event === 'pointerdown' && box.taps.push(handler), self),
        });
        return self;
      },
      text: (x: number, y: number, text: string) => {
        texts.push({ x, y, text });
        return withFallback({ x, y, width: 0, height: 0 });
      },
      image: (x: number, y: number) => withFallback({ x, y }),
      circle: (x: number, y: number) => withFallback({ x, y }),
    }),
    load: withFallback({}),
    scale: withFallback({ width: 720, height: 1280 }),
    events,
    input: events,
    tweens: withFallback({}),
    registry: withFallback({}),
    scene: { start: (key: string, data?: RoomData) => starts.push({ key, data }) },
  });
  scene.preload();
  scene.create();

  const label = texts.find(({ text }) => text === READY);
  const button = boxes.find(({ x, y, taps }) => x === label?.x && y === label?.y && taps.length > 0);
  expect(button, 'a button "Готово" to tap').toBeDefined();
  for (const tap of button?.taps ?? []) {
    tap(FINGER);
  }
  return starts;
}

describe('the hall', () => {
  it('has blue wallpaper, a wooden floor and a big sofa over the whole window, and nothing of the other room (AC5)', () => {
    const game = openGame(player(), IPAD_LANDSCAPE, HALL);

    expectHallInPlace(game);
    for (const picture of [ROOM_WALLPAPER, ROOM_WALLPAPER_BLUE, BEDSIDE_TABLE, BED, EMBLEM]) {
      expect(game.pictures(picture), `${picture.key} of the other room`).toEqual([]);
    }
  });

  it('covers the window with no white stripe and keeps the sofa whole in every window shape and after each of several resizes (AC5)', () => {
    for (const size of EVERY_WINDOW) {
      expectHallInPlace(openGame(player(), size, HALL));
    }
    const game = openGame(player(), IPAD_LANDSCAPE, HALL);
    for (const size of [IPAD_PORTRAIT, VERY_WIDE, VERY_TALL, IPAD_LANDSCAPE]) {
      game.resize(size);

      expectHallInPlace(game);
    }
  });

  it('shows the chosen cat, dog or rabbit on the sofa, and no other pet (AC6)', () => {
    for (const { pet, picture } of PETS_ON_SOFA) {
      const game = openGame(player({ pet }), IPAD_LANDSCAPE, HALL);

      expectPetOnSofa(game, picture, pet);
      for (const other of PETS_ON_SOFA.filter((candidate) => candidate.pet !== pet)) {
        expect(game.pictures(other.picture), `a ${other.pet} next to the ${pet}`).toEqual([]);
      }
    }
  });

  it('keeps the pet sharp and on the sofa after each of several resizes (AC6)', () => {
    for (const { pet, picture } of PETS_ON_SOFA) {
      const game = openGame(player({ pet }), IPAD_LANDSCAPE, HALL);

      for (const size of [IPAD_PORTRAIT, VERY_WIDE, VERY_TALL]) {
        game.resize(size);

        expectPetOnSofa(game, picture, pet);
      }
      const [shown] = game.pictures(picture);
      const texture = shown && game.textureOf(shown);
      expect(texture?.width, `width of the loaded ${pet}`).toBeGreaterThanOrEqual(RASTER_SCALE * PET_SIZE);
      expect(texture?.height, `height of the loaded ${pet}`).toBeGreaterThanOrEqual(RASTER_SCALE * PET_SIZE);
    }
  });

  it('has an empty sofa for a player with no pet (AC6)', () => {
    const game = openGame(player({ pet: 'none' }), IPAD_LANDSCAPE, HALL);

    only(game, SOFA, 'sofa');
    for (const { pet, picture } of PETS_ON_SOFA) {
      expect(game.pictures(picture), `a ${pet} on the sofa`).toEqual([]);
    }
  });

  it('has the character beside the left door, with the look of the other room and the buttons (TECH-120 AC7)', () => {
    const game = openGame(player(), IPAD_LANDSCAPE, HALL);

    expectBesideLeftDoor(game, 'at the start');
    expect(lookOf(game), 'look of the character').toEqual(lookOf(openGame(player(), IPAD_LANDSCAPE)));
    const { width, height } = IPAD_LANDSCAPE;
    for (const [name, { x, y }] of Object.entries(buttonLayout(width, height))) {
      const found = game.shown().filter((shown) => shown.kind === 'circle' && shown.interactive && Math.hypot(shown.x - x, shown.y - y) <= TOLERANCE);
      expect(found, `the button "${name}"`).toHaveLength(1);
    }
  });

  it('lets the character walk to the right edge and back, and jump (AC7)', () => {
    const game = openGame(player(), IPAD_LANDSCAPE, HALL);
    expectBesideLeftDoor(game, 'at the start');
    const start = personOf(game);

    game.hold('up', 160);
    expect(personOf(game).feet, 'in the air').toBeLessThan(start.feet - 1);
    game.run(JUMP_MS);
    expect(personOf(game), 'after the jump').toEqual(start);

    game.hold('right', 500);
    expect(personOf(game).left, 'on the way to the right').toBeGreaterThan(start.left + 1);
    game.hold('right', LONG_WALK_MS, LONG_FRAME_MS);
    expectNear(personOf(game).right, IPAD_LANDSCAPE.width, 'right edge of the character at the end of the walk');
    game.hold('left', LONG_WALK_MS, LONG_FRAME_MS);
    game.run(FRAME_MS);
    expectAt(game, 0, 'after the walk back');
  });

  it('has a child and a grown-up whole beside the left door in every window shape (TECH-120 AC7)', () => {
    for (const size of EVERY_WINDOW) {
      for (const age of [CHILD_AGE, ADULT_AGE, OLDEST_AGE]) {
        expectBesideLeftDoor(openGame(player({ age }), size, HALL), `age ${age}`);
      }
    }
  });

  it('keeps the character whole when it opens in a window of no size that gets its size later (AC7)', () => {
    const game = openGame(player(), NO_SIZE, HALL);
    game.run(FRAME_MS);

    game.resize(WIDE);
    game.run(FRAME_MS);

    expectHallInPlace(game);
    const { left, right, feet } = personOf(game);
    expect(left, 'left edge of the character').toBeGreaterThanOrEqual(-TOLERANCE);
    expect(right, 'right edge of the character').toBeLessThanOrEqual(WIDE.width + TOLERANCE);
    expectNear(feet, (WIDE.height * PERSON_FLOOR_LINE) / ROOM_HEIGHT, 'feet of the character');
  });
});

describe('the button "Готово"', () => {
  beforeEach(() => {
    const { gender, name, age, belt, floor, kimono, pet } = player();
    const saved = JSON.stringify({ gender, name, age, belt, floor, kimono, pet });
    vi.stubGlobal('document', {
      documentElement: { lang: 'ka' },
      title: '',
      createElement: () => ({ value: '', style: { cssText: '' }, addEventListener: () => undefined, blur: () => undefined }),
    });
    vi.stubGlobal('localStorage', { getItem: (key: string) => (key === DRAFT_KEY ? saved : null), setItem: () => undefined });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("asks for the player's room (AC10)", () => {
    expect(tapReady(), 'screens opened').toEqual([{ key: TRAINING_KEY, data: { ...PLAYERS_ROOM, inventory: { slots: [undefined, undefined, undefined, undefined] } } }]);
  });

  it("opens the player's room after a visit to the hall, with the character right of the bed (AC10)", () => {
    const game = openGame(player(), WIDE, HALL);
    expect(game.pictures(HALL_WALLPAPER), 'blue wallpaper of the hall').toHaveLength(1);

    for (const { data } of tapReady()) {
      game.start(data);
    }

    expect(game.pictures(HALL_WALLPAPER), 'the hall after "Готово"').toEqual([]);
    expect(game.pictures(BED), 'the bed after "Готово"').toHaveLength(1);
    const { left, feet } = personOf(game);
    expectNear(left, BED_RIGHT * scaleOf(WIDE), 'left edge of the character');
    expectNear(feet, (WIDE.height * PERSON_FLOOR_LINE) / ROOM_HEIGHT, 'feet of the character');
  });

  it("opens the player's room after a visit to the kitchen, with the character right of the bed (TECH-120 AC8)", () => {
    const game = openGame(player(), WIDE, KITCHEN);
    expect(game.pictures(KITCHEN_WALLPAPER), 'yellow wallpaper of the kitchen').toHaveLength(1);

    for (const { data } of tapReady()) {
      game.start(data);
    }

    expect(game.pictures(KITCHEN_WALLPAPER), 'the kitchen after "Готово"').toEqual([]);
    expect(game.pictures(BED), 'the bed after "Готово"').toHaveLength(1);
    expectAt(game, BED_RIGHT * scaleOf(WIDE), 'after "Готово"');
  });

  it('puts a child and a grown-up in the usual place after a visit to the kitchen, in every window shape (TECH-120 AC8)', () => {
    for (const size of EVERY_WINDOW) {
      for (const age of [CHILD_AGE, ADULT_AGE]) {
        const game = openGame(player({ age }), size, KITCHEN);
        const label = `age ${age} in ${size.width}x${size.height}`;
        expect(game.pictures(KITCHEN_WALLPAPER), `${label}: yellow wallpaper of the kitchen`).toHaveLength(1);

        for (const { data } of tapReady()) {
          game.start(data);
        }

        expect(personOf(game), `${label}: the character`).toEqual(personOf(openGame(player({ age }), size)));
      }
    }
  });
});

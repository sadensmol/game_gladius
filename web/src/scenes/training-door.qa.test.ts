import { describe, expect, it, vi } from 'vitest';

import {
  BED,
  BED_BOY,
  BED_GIRL,
  BEDSIDE_TABLE,
  DOOR,
  DOOR_OPEN,
  EMBLEM,
  HALL_WALLPAPER,
  PET_CAT,
  PET_CAT_SITTING,
  PET_DOG,
  PET_DOG_SITTING,
  PET_RABBIT,
  ROOM_FLOOR,
  ROOM_WALLPAPER,
  ROOM_WALLPAPER_BLUE,
  SOFA,
} from '../assets';
import type { Character } from '../character';
import { type ButtonName, buttonLayout, handPlace, type RoomName, TrainingScene } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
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
// the next room opens within this time after the tap on the hand
const DOOR_TIME_MS = 1_000;

const DOOR_WIDTH = 150;
const DOOR_HEIGHT = 330;
const DOOR_GAP = 10;
const HAND_RADIUS = 50;

const CHILD_AGE = 3;
const ADULT_AGE = 30;

type WindowSize = { readonly width: number; readonly height: number };
type Point = { readonly x: number; readonly y: number };
type Box = { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
type Picture = { readonly key: string; readonly url: string };
type Texture = { readonly url: string; readonly width: number; readonly height: number };
type RoomData = { readonly room?: RoomName };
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
const LANDSCAPE_DESKTOP: WindowSize = { width: 1280, height: 720 };
const VERY_WIDE: WindowSize = { width: 3840, height: 480 };
const VERY_TALL: WindowSize = { width: 320, height: 2160 };
// the character starts away from the door
const WIDE: WindowSize = { width: 2400, height: 800 };
const EVERY_WINDOW = [IPAD_LANDSCAPE, IPAD_PORTRAIT, FOUR_TO_THREE, LANDSCAPE_DESKTOP, VERY_WIDE, VERY_TALL, WIDE];

const ROOMS: readonly RoomName[] = ['bedroom', 'hall'];

const ROOM_URLS: ReadonlySet<string> = new Set(
  [
    ROOM_WALLPAPER,
    ROOM_WALLPAPER_BLUE,
    HALL_WALLPAPER,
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
  ].map(({ url }) => url),
);

function player(age: number = ADULT_AGE): Character {
  return { gender: 'girl', name: 'Nika', age, belt: 'white', floor: 1, kimono: 'white', pet: 'none' };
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
      .filter((shown) => shown.interactive && covers(shown, { x, y }))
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

function scaleOf({ width, height }: WindowSize): number {
  return Math.min(width / ROOM_WIDTH, height / ROOM_HEIGHT);
}

function expectNear(actual: number, expected: number, label: string): void {
  expect(Math.abs(actual - expected), `${label}: ${actual} against ${expected}`).toBeLessThanOrEqual(TOLERANCE);
}

function doorOf(game: Game, label: string): Shown {
  const doors = [...game.pictures(DOOR), ...game.pictures(DOOR_OPEN)];
  const [door] = doors;
  expect(doors, `${label}: one door`).toHaveLength(1);
  if (door === undefined) {
    throw new Error(`${label}: no door`);
  }
  return door;
}

function expectDoorInPlace(game: Game, label: string): void {
  const { width, height } = game.window();
  const where = `${label} in ${width}x${height}`;
  const door = doorOf(game, where);
  const box = boxOf(door);
  const scale = scaleOf({ width, height });

  expectNear(box.width, DOOR_WIDTH * scale, `${where}: width of the door`);
  expectNear(box.height, DOOR_HEIGHT * scale, `${where}: height of the door`);
  expectNear(box.left + box.width, width - DOOR_GAP * scale, `${where}: right edge of the door`);
  expectNear(box.top + box.height, (height * FLOOR_TOP) / ROOM_HEIGHT, `${where}: the door stands where the floor starts`);
  expect(box.top, `${where}: top of the door`).toBeGreaterThanOrEqual(0);

  const order = game.shown();
  const behind = [...game.pictures(ROOM_WALLPAPER), ...game.pictures(HALL_WALLPAPER), ...game.pictures(ROOM_FLOOR)];
  const inFront = [...game.pictures(BED), ...game.pictures(SOFA), ...game.person()];
  expect(behind, `${where}: walls and floor`).toHaveLength(2);
  expect(order.indexOf(door), `${where}: the door in front of the walls and the floor`).toBeGreaterThan(Math.max(...behind.map((shown) => order.indexOf(shown))));
  expect(order.indexOf(door), `${where}: the door behind the furniture and the character`).toBeLessThan(
    Math.min(...inFront.map((shown) => order.indexOf(shown))),
  );
}

function handButtonOf(game: Game): Shown | undefined {
  const { width, height } = game.window();
  const { x, y, radius } = handPlace('door', width, height);
  return game
    .shown()
    .find(
      ({ kind, interactive, ...at }) =>
        kind === 'circle' && interactive && Math.hypot(at.x - x, at.y - y) <= TOLERANCE && Math.abs(at.displayWidth - 2 * radius) <= TOLERANCE,
    );
}

function handDrawingOf(game: Game): Shown | undefined {
  const { width, height } = game.window();
  const { x, y, radius } = handPlace('door', width, height);
  return game.shown().find((shown) => shown.kind === 'graphics' && Math.hypot(shown.x - x, shown.y - y) <= radius);
}

function expectHandButton(game: Game, isShown: boolean, label: string): void {
  const { width, height } = game.window();
  expect(handButtonOf(game) !== undefined, `${label} in ${width}x${height}: the hand button shows`).toBe(isShown);
}

function tapHand(game: Game): void {
  const { width, height } = game.window();
  game.tap(handPlace('door', width, height));
}

// near the four corners of the door, far from the hand in its middle
function doorPoints(game: Game): readonly Point[] {
  const { left, top, width, height } = boxOf(doorOf(game, 'door to tap'));
  return [0.05, 0.95].flatMap((across) => [0.05, 0.95].map((down) => ({ x: left + across * width, y: top + down * height })));
}

function tapDoor(game: Game): void {
  for (const point of doorPoints(game)) {
    game.tap(point);
  }
}

function expectHandOnDoor(game: Game, label: string): void {
  const { width, height } = game.window();
  const where = `${label} in ${width}x${height}`;
  const door = boxOf(doorOf(game, where));
  const button = handButtonOf(game);
  const drawing = handDrawingOf(game);
  expect(button, `${where}: the hand button`).toBeDefined();
  expect(drawing, `${where}: the hand on the button`).toBeDefined();
  if (button === undefined || drawing === undefined) {
    return;
  }

  expectNear(button.displayWidth, 2 * HAND_RADIUS * scaleOf({ width, height }), `${where}: width of the hand button`);
  expectNear(button.x, door.left + door.width / 2, `${where}: the hand in the middle of the door, from the left`);
  expectNear(button.y, door.top + door.height / 2, `${where}: the hand in the middle of the door, from the top`);
  const order = game.shown();
  expect(order.indexOf(button), `${where}: the hand in front of every picture`).toBeGreaterThan(order.map(({ kind }) => kind).lastIndexOf('image'));

  const { settings } = buttonLayout(width, height);
  const atTopLeft = order.filter(({ kind, x, y }) => kind !== 'image' && x < width / 2 && y < height / 2);
  expect(
    atTopLeft.filter(({ x, y }) => Math.hypot(x - settings.x, y - settings.y) > TOLERANCE),
    `${where}: nothing but the settings button at the top left`,
  ).toEqual([]);
}

function roomOf(game: Game): RoomName {
  return game.pictures(HALL_WALLPAPER).length > 0 ? 'hall' : 'bedroom';
}

function walk(game: Game, name: 'left' | 'right'): void {
  game.hold(name, LONG_WALK_MS, LONG_FRAME_MS);
}

describe('the door of a room', () => {
  it("stands whole at the right end of the wall of the player's room, behind the character (AC1)", () => {
    expectDoorInPlace(openGame(player(), IPAD_LANDSCAPE), 'room');
  });

  it('stands there in every window shape and after each of several resizes, in both rooms (AC1, AC8)', () => {
    for (const room of ROOMS) {
      for (const size of EVERY_WINDOW) {
        expectDoorInPlace(openGame(player(), size, { room }), room);
      }
      const game = openGame(player(), IPAD_LANDSCAPE, { room });
      for (const size of [IPAD_PORTRAIT, VERY_WIDE, VERY_TALL, IPAD_LANDSCAPE]) {
        game.resize(size);

        expectDoorInPlace(game, `${room} after a resize`);
      }
    }
  });
});

describe('the hand button', () => {
  it('shows a hand and no text in front of the door, goes away after a walk to the left and comes back after a walk to the right (AC3)', () => {
    const game = openGame(player(), IPAD_LANDSCAPE);

    expectHandButton(game, true, 'at the start, in front of the door');
    const button = handButtonOf(game);
    const drawing = handDrawingOf(game);
    expect(drawing, 'the hand on the button').toBeDefined();
    expect(drawing?.interactive, 'the hand takes no taps from its button').toBe(false);
    const order = game.shown().map(({ x, y, kind }) => `${kind} ${x} ${y}`);
    expect(order.indexOf(`graphics ${drawing?.x} ${drawing?.y}`), 'the hand in front of its button').toBeGreaterThan(
      order.indexOf(`circle ${button?.x} ${button?.y}`),
    );
    expect(game.texts(), 'texts in the room').toBe(0);

    walk(game, 'left');
    expectHandButton(game, false, 'after a walk to the left');
    expect(handDrawingOf(game), 'the hand after a walk to the left').toBeUndefined();

    walk(game, 'right');
    expectHandButton(game, true, 'after a walk to the right');
    expect(handDrawingOf(game), 'the hand after a walk to the right').toBeDefined();
  });

  it('shows in each step of a walk while any part of the character is in front of the door, for a child and a grown-up (AC3)', () => {
    for (const age of [CHILD_AGE, ADULT_AGE]) {
      const game = openGame(player(age), WIDE);
      const { left: doorLeft } = boxOf(doorOf(game, `age ${age}`));
      let stepsAtDoor = 0;

      for (let step = 0; step < 400; step += 1) {
        game.hold('right', FRAME_MS);
        const { right } = personOf(game);
        if (Math.abs(right - doorLeft) > TOLERANCE) {
          expectHandButton(game, right > doorLeft, `age ${age}, character up to ${right}, door from ${doorLeft}`);
        }
        stepsAtDoor += right > doorLeft ? 1 : 0;
      }
      expect(stepsAtDoor, `age ${age}: steps in front of the door`).toBeGreaterThan(0);
    }
  });

  it('opens nothing on a tap on it or on the door while the character is away from the door (AC2)', () => {
    const game = openGame(player(), IPAD_LANDSCAPE);
    walk(game, 'left');

    tapHand(game);
    tapDoor(game);
    game.run(2 * DOOR_TIME_MS);

    expect(roomOf(game), 'the room after a tap away from the door').toBe('bedroom');
    expect(game.pictures(DOOR), 'a closed door').toHaveLength(1);
    walk(game, 'right');
    expect(roomOf(game), 'the room after the walk to the door').toBe('bedroom');
    tapDoor(game);
    game.run(DOOR_TIME_MS);
    expect(roomOf(game), 'the room after a tap at the door').toBe('hall');
  });

  it('is in the middle of the door in both rooms, in front of every picture, and nothing of it is at the top left (AC1)', () => {
    for (const room of ROOMS) {
      const game = openGame(player(), IPAD_LANDSCAPE, { room });
      walk(game, 'right');

      expectHandOnDoor(game, room);
    }
  });

  it('is in the middle of the door in every window shape and after each of several resizes, in both rooms (AC1)', () => {
    for (const room of ROOMS) {
      const resized = openGame(player(), IPAD_LANDSCAPE, { room });
      for (const size of EVERY_WINDOW) {
        const game = openGame(player(), size, { room });
        walk(game, 'right');
        expectHandOnDoor(game, room);

        resized.resize(size);
        walk(resized, 'right');
        expectHandOnDoor(resized, `${room} after a resize`);
      }
    }
  });

  it('opens the hall once on a tap on any part of the door (AC2)', () => {
    for (const corner of [0, 1, 2, 3]) {
      const game = openGame(player(), IPAD_LANDSCAPE);
      const point = doorPoints(game)[corner];

      game.tap(point ?? { x: 0, y: 0 });
      game.run(FRAME_MS);

      expect(game.pictures(DOOR_OPEN), `corner ${corner}: an open door right after the tap`).toHaveLength(1);
      game.run(DOOR_TIME_MS);
      expect(roomOf(game), `corner ${corner}: the room after a second`).toBe('hall');
      game.run(2 * DOOR_TIME_MS);
      expect(game.restarts, `corner ${corner}: rooms opened`).toEqual([{ room: 'hall' }]);
    }
  });

  it('opens the door on a tap, and the hall within a second (AC2)', () => {
    const game = openGame(player(), IPAD_LANDSCAPE);
    expect(game.pictures(DOOR), 'a closed door before the tap').toHaveLength(1);

    tapHand(game);
    game.run(FRAME_MS);

    expect(game.pictures(DOOR_OPEN), 'an open door right after the tap').toHaveLength(1);
    expect(game.pictures(DOOR), 'no closed door after the tap').toEqual([]);
    expectDoorInPlace(game, 'the open door');
    expect(roomOf(game), 'the room while the door opens').toBe('bedroom');
    game.run(DOOR_TIME_MS);
    expect(roomOf(game), 'the room after a second').toBe('hall');
    expect(game.restarts, 'rooms opened').toEqual([{ room: 'hall' }]);
    expect(game.pictures(DOOR), 'a closed door in the hall').toHaveLength(1);
  });

  it('opens the hall once after several taps on it and on the door, and the player stays there (AC2)', () => {
    const game = openGame(player(), IPAD_LANDSCAPE);

    for (let tap = 0; tap < 4; tap += 1) {
      tapHand(game);
      tapDoor(game);
      game.run(100);
    }
    game.run(5 * DOOR_TIME_MS);

    expect(game.restarts, 'rooms opened').toEqual([{ room: 'hall' }]);
    expect(roomOf(game), 'the room at the end').toBe('hall');
  });

  it('opens the hall within a second of the first tap while the player goes on tapping (AC2)', () => {
    const game = openGame(player(), IPAD_LANDSCAPE);

    for (let passed = 0; passed < DOOR_TIME_MS; passed += 100) {
      tapHand(game);
      game.run(100, 10);
    }

    expect(roomOf(game), 'the room a second after the first tap').toBe('hall');
  });

  it('opens the hall once also when one frame takes 5 seconds (AC2)', () => {
    const game = openGame(player(), IPAD_LANDSCAPE);

    tapHand(game);
    game.run(5_000, 5_000);
    game.run(DOOR_TIME_MS);

    expect(roomOf(game), 'the room after the slow frame').toBe('hall');
    expect(game.restarts, 'rooms opened').toEqual([{ room: 'hall' }]);
  });

  it("leads from the door of the hall back to the player's room, and then to the hall again (AC2)", () => {
    const game = openGame(player(), IPAD_LANDSCAPE, { room: 'hall' });
    expect(roomOf(game), 'the first room').toBe('hall');

    walk(game, 'right');
    expectHandButton(game, true, 'at the door of the hall');
    tapHand(game);
    game.run(FRAME_MS);
    expect(game.pictures(DOOR_OPEN), 'the open door of the hall').toHaveLength(1);
    game.run(DOOR_TIME_MS);
    expect(roomOf(game), 'the room behind the door of the hall').toBe('bedroom');

    tapHand(game);
    game.run(DOOR_TIME_MS);
    expect(roomOf(game), 'the room behind the door of the room').toBe('hall');
    expect(game.restarts, 'rooms opened').toEqual([{ room: 'bedroom' }, { room: 'hall' }]);
  });

  it('is hidden when the character comes into the hall and shows at its door, for a child and a grown-up in every window shape (AC3)', () => {
    for (const size of EVERY_WINDOW) {
      for (const age of [CHILD_AGE, ADULT_AGE]) {
        const game = openGame(player(age), size, { room: 'hall' });

        expectHandButton(game, false, `age ${age}, at the left edge of the hall`);
        walk(game, 'right');
        expectHandButton(game, true, `age ${age}, at the door of the hall`);
      }
    }
  });
});

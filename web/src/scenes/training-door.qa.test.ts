import { describe, expect, it, vi } from 'vitest';

import {
  BED,
  BED_BOY,
  BED_GIRL,
  BEDSIDE_TABLE,
  CORRIDOR_WALLPAPER,
  DOOR,
  DOOR_OPEN,
  EMBLEM,
  HALL_WALLPAPER,
  KITCHEN_CHAIRS,
  KITCHEN_FLOOR,
  KITCHEN_FURNITURE,
  KITCHEN_TABLE,
  KITCHEN_WALLPAPER,
  LIFT_DOORS,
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
  TOILET_DOOR_OPEN,
} from '../assets';
import type { Character } from '../character';
import { isSchoolGoal, type RecordedText, recordSceneText } from '../qa/school98/legacy-goal';
import { inventoryLayout } from './inventory-bar';
import { type ButtonName, buttonLayout, type HandPart, handPlace, TrainingScene } from './training';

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

// longer than the walk of a child, which is slow, through the widest window, in frames that keep the test fast
const LONG_WALK_MS = 40_000;
const WALK_FRAME_MS = 500;
const LONG_FRAME_MS = 50;
// the long walks take seconds of pure calculation, and several times longer on a busy machine
const LONG_WALKS_TIMEOUT_MS = 60_000;
// the next room opens within this time after the tap on the hand
const DOOR_TIME_MS = 1_000;
// clear of a door before the next room opens
const WALK_AWAY_MS = 200;

const DOOR_WIDTH = 150;
const DOOR_HEIGHT = 330;
const DOOR_GAP = 10;
// between a door and the character that came through it
const BESIDE_DOOR_GAP = 10;
const PERSON_FLOOR_LINE = 580;
// in pixels, and smaller with the room in a window smaller than 800x600
const HAND_RADIUS = 30;
const HAND_REACH = DOOR_WIDTH / 2;

const CHILD_AGE = 3;
const ADULT_AGE = 30;

type RoomName = 'bedroom' | 'hall' | 'kitchen' | 'corridor';
type WindowSize = { readonly width: number; readonly height: number };
type Point = { readonly x: number; readonly y: number };
type Box = { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
type Picture = { readonly key: string; readonly url: string };
type Texture = { readonly url: string; readonly width: number; readonly height: number };
type RoomData = { readonly room?: RoomName; readonly from?: RoomName; readonly kimonoOn?: boolean };
// the end of the wall where a door stands
type End = 'left' | 'right';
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
  readonly texts: () => readonly RecordedText[];
  readonly restarts: readonly (RoomData | undefined)[];
  readonly textureOf: (shown: Shown) => Texture | undefined;
  readonly pictures: (picture: Picture | undefined) => readonly Shown[];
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

// at the right end of the corridor is the lift
const ENDS_WITH_DOOR: Readonly<Record<RoomName, readonly End[]>> = {
  bedroom: ['right'],
  hall: ['left', 'right'],
  kitchen: ['left', 'right'],
  corridor: ['left'],
};

type Step = { readonly takes: End; readonly room: RoomName; readonly comesOut: End };

// from the player's room to the kitchen and back: the door the character takes, and where it comes out
const TRIP: readonly Step[] = [
  { takes: 'right', room: 'hall', comesOut: 'left' },
  { takes: 'right', room: 'kitchen', comesOut: 'left' },
  { takes: 'left', room: 'hall', comesOut: 'right' },
  { takes: 'left', room: 'bedroom', comesOut: 'right' },
];

// the door to the corridor opens only for a character that wears the kimono
const KITCHEN_IN_KIMONO: RoomData = { room: 'kitchen', kimonoOn: true };

// from the kitchen to the corridor and back, twice
const CORRIDOR_TRIP: readonly Step[] = [
  { takes: 'right', room: 'corridor', comesOut: 'left' },
  { takes: 'left', room: 'kitchen', comesOut: 'right' },
  { takes: 'right', room: 'corridor', comesOut: 'left' },
  { takes: 'left', room: 'kitchen', comesOut: 'right' },
];

// every door, and the room behind it
const DOORS: readonly { readonly room: RoomName; readonly end: End; readonly leadsTo: RoomName }[] = [
  { room: 'bedroom', end: 'right', leadsTo: 'hall' },
  { room: 'hall', end: 'left', leadsTo: 'bedroom' },
  { room: 'hall', end: 'right', leadsTo: 'kitchen' },
  { room: 'kitchen', end: 'left', leadsTo: 'hall' },
  { room: 'kitchen', end: 'right', leadsTo: 'corridor' },
  { room: 'corridor', end: 'left', leadsTo: 'kitchen' },
];

const DOOR_PARTS: Readonly<Record<End, HandPart>> = { left: 'leftDoor', right: 'door' };

// the red proof runs this file on a tree that has no kitchen yet, so a picture of it can be missing there
const ROOM_URLS: ReadonlySet<string | undefined> = new Set(
  [
    ROOM_WALLPAPER,
    ROOM_WALLPAPER_BLUE,
    HALL_WALLPAPER,
    KITCHEN_WALLPAPER,
    KITCHEN_FLOOR,
    KITCHEN_FURNITURE,
    KITCHEN_TABLE,
    KITCHEN_CHAIRS,
    CORRIDOR_WALLPAPER,
    LIFT_DOORS,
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
    TOILET_DOOR_OPEN,
  ].map((picture: Picture | undefined) => picture?.url),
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
  let texts: RecordedText[] = [];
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
    texts = [];
    Object.assign(scene, {
      scale,
      events: withFallback({ on: listen, once: listen }),
      add: withFallback({
        image: (x: number, y: number, key: string) => draw('image', x, y, 0, key),
        circle: (x = 0, y = 0, radius = 128) => draw('circle', x, y, 2 * radius),
        triangle: (x = 0, y = 0) => draw('triangle', x, y, 1),
        graphics: () => draw('graphics', 0, 0, 1),
        text: (_x: number, _y: number, text: string | number) => recordSceneText({ calls: [], texts, text }),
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
    pictures: (picture) =>
      visible().filter(({ kind, key }) => kind === 'image' && picture !== undefined && picture.url !== '' && textures.get(key)?.url === picture.url),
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

function doorAt(game: Game, end: End, label: string): Shown {
  const { width, height } = game.window();
  const doors = [...game.pictures(DOOR), ...game.pictures(DOOR_OPEN)].filter((shown) => {
    const { left, width: doorWidth } = boxOf(shown);
    return left + doorWidth / 2 < width / 2 === (end === 'left');
  });
  const [door] = doors;
  expect(doors, `${label} in ${width}x${height}: one door on the ${end}`).toHaveLength(1);
  if (door === undefined) {
    throw new Error(`${label}: no door on the ${end}`);
  }
  return door;
}

function expectDoorsInPlace(game: Game, room: RoomName, label: string): void {
  const { width, height } = game.window();
  const where = `${label} in ${width}x${height}`;
  const scale = scaleOf({ width, height });
  expect(roomOf(game), `${where}: the room`).toBe(room);
  expect([...game.pictures(DOOR), ...game.pictures(DOOR_OPEN)], `${where}: doors`).toHaveLength(ENDS_WITH_DOOR[room].length);

  const order = game.shown();
  const behind = [ROOM_WALLPAPER, HALL_WALLPAPER, KITCHEN_WALLPAPER, ROOM_FLOOR, KITCHEN_FLOOR].flatMap(game.pictures);
  const inFront = [...[BED, SOFA, KITCHEN_FURNITURE].flatMap(game.pictures), ...game.person()];
  expect(behind, `${where}: walls and floor`).toHaveLength(2);
  for (const end of ENDS_WITH_DOOR[room]) {
    const door = doorAt(game, end, label);
    const box = boxOf(door);
    const left = end === 'left' ? DOOR_GAP * scale : width - (DOOR_GAP + DOOR_WIDTH) * scale;

    expectNear(box.width, DOOR_WIDTH * scale, `${where}: width of the ${end} door`);
    expectNear(box.height, DOOR_HEIGHT * scale, `${where}: height of the ${end} door`);
    expectNear(box.left, left, `${where}: left edge of the ${end} door`);
    expectNear(box.top + box.height, (height * FLOOR_TOP) / ROOM_HEIGHT, `${where}: the ${end} door stands where the floor starts`);
    expect(box.top, `${where}: top of the ${end} door`).toBeGreaterThanOrEqual(0);
    expect(order.indexOf(door), `${where}: the ${end} door in front of the walls and the floor`).toBeGreaterThan(
      Math.max(...behind.map((shown) => order.indexOf(shown))),
    );
    expect(order.indexOf(door), `${where}: the ${end} door behind the furniture and the character`).toBeLessThan(
      Math.min(...inFront.map((shown) => order.indexOf(shown))),
    );
  }
}

function expectDoorsInEveryWindow(room: RoomName): void {
  for (const size of EVERY_WINDOW) {
    expectDoorsInPlace(openGame(player(), size, { room }), room, room);
  }
  const game = openGame(player(), IPAD_LANDSCAPE, { room });
  for (const size of [IPAD_PORTRAIT, VERY_WIDE, VERY_TALL, IPAD_LANDSCAPE]) {
    game.resize(size);

    expectDoorsInPlace(game, room, `${room} after a resize`);
  }
}

function handButtonOf(game: Game, end: End): Shown | undefined {
  const { width, height } = game.window();
  const { x, y, radius } = handPlace(DOOR_PARTS[end], width, height);
  return game
    .shown()
    .find(
      ({ kind, interactive, ...at }) =>
        kind === 'circle' && interactive && Math.hypot(at.x - x, at.y - y) <= TOLERANCE && Math.abs(at.displayWidth - 2 * radius) <= TOLERANCE,
    );
}

// the moving arms and legs are drawings in the frame of the character
function isLimbs(game: Game, { kind, x, y }: Shown): boolean {
  const [body] = game.person();
  return kind === 'graphics' && body !== undefined && Math.hypot(x - body.x, y - body.y) <= TOLERANCE;
}

function handDrawingOf(game: Game, end: End): Shown | undefined {
  const { width, height } = game.window();
  const { x, y, radius } = handPlace(DOOR_PARTS[end], width, height);
  return game.shown().find((shown) => shown.kind === 'graphics' && !isLimbs(game, shown) && Math.hypot(shown.x - x, shown.y - y) <= radius);
}

function expectHandButton(game: Game, end: End, isShown: boolean, label: string): void {
  const { width, height } = game.window();
  expect(handButtonOf(game, end) !== undefined, `${label} in ${width}x${height}: the hand button on the ${end} door shows`).toBe(isShown);
}

function tapHand(game: Game, end: End): void {
  const { width, height } = game.window();
  game.tap(handPlace(DOOR_PARTS[end], width, height));
}

function doorPoints(game: Game, end: End): readonly Point[] {
  const { left, top, width, height } = boxOf(doorAt(game, end, 'door to tap'));
  return [0.05, 0.95].flatMap((across) => [0.05, 0.95].map((down) => ({ x: left + across * width, y: top + down * height })));
}

function tapDoor(game: Game, end: End): void {
  for (const point of doorPoints(game, end)) {
    game.tap(point);
  }
}

function expectHandOnDoor(game: Game, end: End, label: string): void {
  const { width, height } = game.window();
  const where = `${label}, ${end} door in ${width}x${height}`;
  const door = boxOf(doorAt(game, end, where));
  const button = handButtonOf(game, end);
  const drawing = handDrawingOf(game, end);
  expect(button, `${where}: the hand button`).toBeDefined();
  expect(drawing, `${where}: the hand on the button`).toBeDefined();
  if (button === undefined || drawing === undefined) {
    return;
  }

  expectNear(button.displayWidth, 2 * HAND_RADIUS * Math.min(scaleOf({ width, height }), 1), `${where}: width of the hand button`);
  expect(button.x, `${where}: the hand is right of the door's left edge`).toBeGreaterThan(door.left);
  expect(button.x, `${where}: the hand is left of the door's right edge`).toBeLessThan(door.left + door.width);
  expectNear(button.y, door.top + door.height / 2, `${where}: the hand in the middle of the door, from the top`);
  expectNear(drawing.x, button.x, `${where}: the drawing follows the button horizontally`);
  expectNear(drawing.y, button.y, `${where}: the drawing follows the button vertically`);
  const order = game.shown();
  expect(order.indexOf(button), `${where}: the hand in front of every picture`).toBeGreaterThan(order.map(({ kind }) => kind).lastIndexOf('image'));

  const { settings } = buttonLayout(width, height);
  const inventoryBoxes = inventoryLayout(width, height);
  const inventoryIcons = order.filter((shown) => shown.kind === 'graphics' && shown.depth === 1
    && inventoryBoxes.some((box) => Math.hypot(shown.x - box.x - box.width / 2, shown.y - box.y - box.height / 2) <= TOLERANCE));
  const settingsButton = order.find((shown) => shown.kind === 'circle' && shown.interactive
    && Math.hypot(shown.x - settings.x, shown.y - settings.y) <= TOLERANCE) ?? expect.fail(`${where}: missing settings button`);
  for (const box of inventoryBoxes) {
    for (const target of [settingsButton, button]) {
      const x = Math.max(box.x, Math.min(target.x, box.x + box.width));
      const y = Math.max(box.y, Math.min(target.y, box.y + box.height));
      expect(Math.hypot(target.x - x, target.y - y), `${where}: inventory stays clear of the actual settings and door-hand targets`)
        .toBeGreaterThanOrEqual(target.displayWidth / 2);
    }
  }
  const atTopLeft = order.filter((shown) => shown.kind !== 'image' && !isLimbs(game, shown) && !inventoryIcons.includes(shown)
    && shown.x < width / 2 && shown.y < height / 2);
  expect(
    atTopLeft.filter((shown) => shown !== button && shown !== drawing && Math.hypot(shown.x - settings.x, shown.y - settings.y) > TOLERANCE),
    `${where}: nothing but the settings button at the top left`,
  ).toEqual([]);
}

function roomOf(game: Game): RoomName | undefined {
  const wallpapers = { bedroom: ROOM_WALLPAPER, hall: HALL_WALLPAPER, kitchen: KITCHEN_WALLPAPER, corridor: CORRIDOR_WALLPAPER } as const;
  return (['bedroom', 'hall', 'kitchen', 'corridor'] as const).find((room) => game.pictures(wallpapers[room]).length > 0);
}

function roomsOpened(game: Game): readonly (RoomName | undefined)[] {
  return game.restarts.map((data) => data?.room);
}

function walk(game: Game, name: 'left' | 'right'): void {
  game.hold(name, LONG_WALK_MS, WALK_FRAME_MS);
}

// to the first place where the hand of the door shows
function walkToHand(game: Game, end: End): void {
  for (let step = 0; step < 400 && handButtonOf(game, end) === undefined; step += 1) {
    game.hold(end, FRAME_MS);
  }
}

// how far the middle of the character is from where the hand of the door shows; negative at the door
function beforeDoor(game: Game, end: End): number {
  const { left, right } = personOf(game);
  const { width, height } = game.window();
  const hand = handPlace(DOOR_PARTS[end], width, height);
  return Math.abs((left + right) / 2 - hand.x) - HAND_REACH * scaleOf({ width, height });
}

function goThrough(game: Game, end: End, label: string): void {
  walk(game, end);
  expectHandButton(game, end, true, `${label}, at the ${end} door`);
  tapHand(game, end);
  game.run(DOOR_TIME_MS);
}

function expectBesideDoor(game: Game, end: End, label: string): void {
  const { width, height } = game.window();
  const where = `${label} in ${width}x${height}`;
  const door = boxOf(doorAt(game, end, label));
  const { left, right, feet } = personOf(game);
  const gap = end === 'left' ? left - (door.left + door.width) : door.left - right;
  expectNear(gap, BESIDE_DOOR_GAP * scaleOf({ width, height }), `${where}: from the ${end} door to the character`);
  expect(left, `${where}: left edge of the character`).toBeGreaterThanOrEqual(-TOLERANCE);
  expect(right, `${where}: right edge of the character`).toBeLessThanOrEqual(width + TOLERANCE);
  expectNear(feet, (height * PERSON_FLOOR_LINE) / ROOM_HEIGHT, `${where}: feet of the character`);
  expectHandButton(game, end, false, `${label}, beside the ${end} door`);
}

function expectTrip(game: Game, label: string, trip: readonly Step[] = TRIP): void {
  for (const { takes, room, comesOut } of trip) {
    const where = `${label}, the ${room} behind the ${takes} door`;
    goThrough(game, takes, where);
    expect(roomOf(game), where).toBe(room);
    expectBesideDoor(game, comesOut, where);
  }
  expect(roomsOpened(game), `${label}: rooms opened`).toEqual(trip.map(({ room }) => room));
}

describe('the door of a room', () => {
  it("stands whole at the right end of the wall of the player's room, behind the character (AC1)", () => {
    expectDoorsInPlace(openGame(player(), IPAD_LANDSCAPE), 'bedroom', 'room');
  });

  it("stands there in every window shape and after each of several resizes, in the player's room (AC1)", () => {
    expectDoorsInEveryWindow('bedroom');
  });

  it('stands at each end of the wall of the hall, behind the sofa and the character (TECH-120 AC1)', () => {
    expectDoorsInPlace(openGame(player(), IPAD_LANDSCAPE, { room: 'hall' }), 'hall', 'hall');
  });

  it('stands at both ends of the hall in every window shape and after each of several resizes (TECH-120 AC1)', () => {
    expectDoorsInEveryWindow('hall');
  });

  it('stands at each end of the kitchen, in every window shape and after each of several resizes (TECH-122 AC1)', () => {
    expectDoorsInEveryWindow('kitchen');
  });
});

describe('the hand button', { timeout: LONG_WALKS_TIMEOUT_MS }, () => {
  it('shows a hand and no text in front of the door, goes away after a walk to the left and comes back after a walk to the right (AC3)', () => {
    const game = openGame(player(), IPAD_LANDSCAPE);

    expectHandButton(game, 'right', true, 'at the start, in front of the door');
    const button = handButtonOf(game, 'right');
    const drawing = handDrawingOf(game, 'right');
    expect(drawing, 'the hand on the button').toBeDefined();
    expect(drawing?.interactive, 'the hand takes no taps from its button').toBe(false);
    const order = game.shown().map(({ x, y, kind }) => `${kind} ${x} ${y}`);
    expect(order.indexOf(`graphics ${drawing?.x} ${drawing?.y}`), 'the hand in front of its button').toBeGreaterThan(
      order.indexOf(`circle ${button?.x} ${button?.y}`),
    );
    expect(game.texts().filter(({ text, visible }) => visible && !isSchoolGoal(text)).map(({ text }) => text), 'no extra hand or door text beside inventory and the school HUD').toEqual(['ინვენტარი · ცარიელი']);
    expect(game.texts().filter(({ interactive }) => interactive), 'the goal takes no taps').toEqual([]);

    walk(game, 'left');
    expectHandButton(game, 'right', false, 'after a walk to the left');
    expect(handDrawingOf(game, 'right'), 'the hand after a walk to the left').toBeUndefined();

    walk(game, 'right');
    expectHandButton(game, 'right', true, 'after a walk to the right');
    expect(handDrawingOf(game, 'right'), 'the hand after a walk to the right').toBeDefined();
  });

  it('shows in each step of a walk while the middle of the character is within half a door of the middle of the door, for a child and a grown-up (AC3)', () => {
    for (const age of [CHILD_AGE, ADULT_AGE]) {
      const game = openGame(player(age), WIDE);
      let stepsAtDoor = 0;
      let stepsAway = 0;

      for (let step = 0; step < 400; step += 1) {
        game.hold('right', FRAME_MS);
        const before = beforeDoor(game, 'right');
        if (Math.abs(before) > TOLERANCE) {
          expectHandButton(game, 'right', before < 0, `age ${age}, ${before} before the door`);
        }
        stepsAtDoor += before < 0 ? 1 : 0;
        stepsAway += before > TOLERANCE ? 1 : 0;
      }
      expect(stepsAtDoor, `age ${age}: steps in front of the door`).toBeGreaterThan(0);
      expect(stepsAway, `age ${age}: steps outside hand reach`).toBeGreaterThan(0);
    }
  });

  it('opens nothing on a tap on it or on the door while the character is away from the door (AC2)', () => {
    const game = openGame(player(), IPAD_LANDSCAPE);
    walk(game, 'left');

    tapHand(game, 'right');
    tapDoor(game, 'right');
    game.run(2 * DOOR_TIME_MS);

    expect(roomOf(game), 'the room after a tap away from the door').toBe('bedroom');
    expect(game.pictures(DOOR), 'a closed door').toHaveLength(1);
    walk(game, 'right');
    expect(roomOf(game), 'the room after the walk to the door').toBe('bedroom');
    tapDoor(game, 'right');
    game.run(DOOR_TIME_MS);
    expect(roomOf(game), 'the room after a tap at the door').toBe('hall');
  });

  it('is in the middle of the door in both rooms, in front of every picture, and nothing of it is at the top left (AC1)', () => {
    for (const { room, end } of DOORS) {
      const game = openGame(player(), IPAD_LANDSCAPE, { room });
      walk(game, end);

      expectHandOnDoor(game, end, room);
    }
  });

  it('is in the middle of the door in every window shape and after each of several resizes, in both rooms (AC1)', () => {
    for (const { room, end } of DOORS) {
      const resized = openGame(player(), IPAD_LANDSCAPE, { room });
      for (const size of EVERY_WINDOW) {
        const game = openGame(player(), size, { room });
        walk(game, end);
        expectHandOnDoor(game, end, room);

        resized.resize(size);
        walk(resized, end);
        expectHandOnDoor(resized, end, `${room} after a resize`);
      }
    }
  });

  it('opens the hall once on a tap on any part of the door (AC2)', () => {
    for (const { room, end, leadsTo } of DOORS) {
      for (const corner of [0, 1, 2, 3]) {
        const label = `${end} door of the ${room}, corner ${corner}`;
        const game = openGame(player(), IPAD_LANDSCAPE, { room, kimonoOn: room === 'kitchen' });
        walk(game, end);
        const point = doorPoints(game, end)[corner];

        game.tap(point ?? { x: 0, y: 0 });
        game.run(FRAME_MS);

        expect(game.pictures(DOOR_OPEN), `${label}: an open door right after the tap`).toEqual([doorAt(game, end, label)]);
        game.run(DOOR_TIME_MS);
        expect(roomOf(game), `${label}: the room after a second`).toBe(leadsTo);
        game.run(2 * DOOR_TIME_MS);
        expect(roomsOpened(game), `${label}: rooms opened`).toEqual([leadsTo]);
      }
    }
  });

  it('opens the door on a tap, and the hall within a second (AC2)', () => {
    const game = openGame(player(), IPAD_LANDSCAPE);
    expect(game.pictures(DOOR), 'a closed door before the tap').toHaveLength(1);

    tapHand(game, 'right');
    game.run(FRAME_MS);

    expect(game.pictures(DOOR_OPEN), 'an open door right after the tap').toHaveLength(1);
    expect(game.pictures(DOOR), 'no closed door after the tap').toEqual([]);
    expectDoorsInPlace(game, 'bedroom', 'the open door');
    expect(roomOf(game), 'the room while the door opens').toBe('bedroom');
    game.run(DOOR_TIME_MS);
    expect(roomOf(game), 'the room after a second').toBe('hall');
    expect(roomsOpened(game), 'rooms opened').toEqual(['hall']);
    expect(game.pictures(DOOR_OPEN), 'an open door in the hall').toEqual([]);
  });

  it('opens the hall once after several taps on it and on the door, and the player stays there (AC2)', () => {
    const game = openGame(player(), IPAD_LANDSCAPE);

    for (let tap = 0; tap < 4; tap += 1) {
      tapHand(game, 'right');
      tapDoor(game, 'right');
      game.run(100);
    }
    game.run(5 * DOOR_TIME_MS);

    expect(roomsOpened(game), 'rooms opened').toEqual(['hall']);
    expect(roomOf(game), 'the room at the end').toBe('hall');
  });

  it('opens the hall within a second of the first tap while the player goes on tapping (AC2)', () => {
    const game = openGame(player(), IPAD_LANDSCAPE);

    for (let passed = 0; passed < DOOR_TIME_MS; passed += 100) {
      tapHand(game, 'right');
      game.run(100, 10);
    }

    expect(roomOf(game), 'the room a second after the first tap').toBe('hall');
  });

  it('opens the hall once also when one frame takes 5 seconds (AC2)', () => {
    const game = openGame(player(), IPAD_LANDSCAPE);

    tapHand(game, 'right');
    game.run(5_000, 5_000);
    game.run(DOOR_TIME_MS);

    expect(roomOf(game), 'the room after the slow frame').toBe('hall');
    expect(roomsOpened(game), 'rooms opened').toEqual(['hall']);
  });

  it("leads from the door of the hall back to the player's room, and then to the hall again (AC2)", () => {
    const game = openGame(player(), IPAD_LANDSCAPE, { room: 'hall' });
    expect(roomOf(game), 'the first room').toBe('hall');

    walk(game, 'left');
    expectHandButton(game, 'left', true, 'at the door of the hall to the room');
    tapHand(game, 'left');
    game.run(DOOR_TIME_MS);
    expect(roomOf(game), 'the room behind the left door of the hall').toBe('bedroom');

    walk(game, 'right');
    tapHand(game, 'right');
    game.run(DOOR_TIME_MS);
    expect(roomOf(game), 'the room behind the door of the room').toBe('hall');
    expect(roomsOpened(game), 'rooms opened').toEqual(['bedroom', 'hall']);
  });

  it("opens the left door of the hall, and the player's room within a second (TECH-120 AC2)", () => {
    const game = openGame(player(), IPAD_LANDSCAPE, { room: 'hall' });

    walk(game, 'left');
    expectHandButton(game, 'left', true, 'at the left door of the hall');
    tapHand(game, 'left');
    game.run(FRAME_MS);

    expect(game.pictures(DOOR_OPEN), 'the open door').toEqual([doorAt(game, 'left', 'the hall')]);
    expect(game.pictures(DOOR), 'the closed door').toEqual([doorAt(game, 'right', 'the hall')]);
    game.run(DOOR_TIME_MS);
    expect(roomOf(game), 'the room behind the left door').toBe('bedroom');
    expect(roomsOpened(game), 'rooms opened').toEqual(['bedroom']);
  });

  it('shows in the hall at each of the two doors and takes no tap between them, for a child and a grown-up (TECH-120 AC2)', () => {
    for (const age of [CHILD_AGE, ADULT_AGE]) {
      const game = openGame(player(age), WIDE, { room: 'hall' });
      const steps = { atLeft: 0, between: 0, atRight: 0 };
      walk(game, 'left');

      // enough for a child, which is slow, to walk to the other edge
      for (let step = 0; step < 300; step += 1) {
        game.hold('right', LONG_FRAME_MS, LONG_FRAME_MS);
        const fromLeftDoor = beforeDoor(game, 'left');
        const fromRightDoor = beforeDoor(game, 'right');
        if (Math.min(Math.abs(fromLeftDoor), Math.abs(fromRightDoor)) <= TOLERANCE) {
          continue;
        }
        const place = fromLeftDoor < 0 ? 'atLeft' : fromRightDoor < 0 ? 'atRight' : 'between';
        steps[place] += 1;
        const label = `age ${age}, ${fromLeftDoor} before the left door, ${fromRightDoor} before the right one`;
        expectHandButton(game, 'left', place === 'atLeft', label);
        expectHandButton(game, 'right', place === 'atRight', label);
        if (place === 'between') {
          for (const end of ENDS_WITH_DOOR.hall) {
            tapHand(game, end);
            tapDoor(game, end);
          }
        }
      }

      expect(Math.min(...Object.values(steps)), `age ${age}: steps at each place`).toBeGreaterThan(0);
      expect(roomsOpened(game), `age ${age}: rooms opened`).toEqual([]);
    }
  });

  it('opens the right door of the hall, and the kitchen within a second (TECH-120 AC3)', () => {
    const game = openGame(player(), IPAD_LANDSCAPE, { room: 'hall' });

    walk(game, 'right');
    expectHandButton(game, 'right', true, 'at the right door of the hall');
    tapHand(game, 'right');
    game.run(FRAME_MS);

    expect(game.pictures(DOOR_OPEN), 'the open door').toEqual([doorAt(game, 'right', 'the hall')]);
    expect(game.pictures(DOOR), 'the closed door').toEqual([doorAt(game, 'left', 'the hall')]);
    game.run(DOOR_TIME_MS);
    expect(roomOf(game), 'the room behind the right door').toBe('kitchen');
    expect(roomsOpened(game), 'rooms opened').toEqual(['kitchen']);
  });

  it('leads to the room of the door it opened, also when the character walks away meanwhile (TECH-120 AC3)', () => {
    for (const { room, from, end, away } of [
      { room: 'hall', from: 'kitchen', end: 'right', away: 'left' },
      { room: 'hall', from: 'bedroom', end: 'left', away: 'right' },
      { room: 'kitchen', from: 'hall', end: 'left', away: 'right' },
      { room: 'kitchen', from: 'corridor', end: 'right', away: 'left' },
      { room: 'corridor', from: 'kitchen', end: 'left', away: 'right' },
    ] as const) {
      const game = openGame(player(CHILD_AGE), IPAD_LANDSCAPE, { room, from, kimonoOn: from === 'corridor' });
      const label = `the ${end} door of the ${room}`;
      walkToHand(game, end);
      expectHandButton(game, end, true, `at ${label}`);

      tapHand(game, end);
      game.hold(away, WALK_AWAY_MS);

      expectHandButton(game, end, false, `away from ${label}`);
      expect(game.pictures(DOOR_OPEN), `${label}, open`).toHaveLength(1);
      expect(roomsOpened(game), `${label}: rooms opened before the walk ends`).toEqual([]);
      game.run(DOOR_TIME_MS);
      expect(roomOf(game), `the room behind ${label}`).toBe(from);
      expect(roomsOpened(game), `${label}: rooms opened`).toEqual([from]);
    }
  });

  it('opens the left door of the kitchen, and the hall within a second (TECH-120 AC5)', () => {
    const game = openGame(player(), IPAD_LANDSCAPE, { room: 'kitchen' });
    expect(roomOf(game), 'the first room').toBe('kitchen');

    walk(game, 'left');
    expectHandButton(game, 'left', true, 'at the door of the kitchen');
    tapHand(game, 'left');
    game.run(FRAME_MS);

    expect(game.pictures(DOOR_OPEN), 'the open door').toEqual([doorAt(game, 'left', 'the kitchen')]);
    expect(game.pictures(DOOR), 'the closed door').toEqual([doorAt(game, 'right', 'the kitchen')]);
    game.run(DOOR_TIME_MS);
    expect(roomOf(game), 'the room behind the left door of the kitchen').toBe('hall');
    expect(roomsOpened(game), 'rooms opened').toEqual(['hall']);
  });

  it('shows on the right door of the kitchen only in front of it, and takes no tap away from it (TECH-122 AC1)', () => {
    const game = openGame(player(), IPAD_LANDSCAPE, { room: 'kitchen' });

    expectHandButton(game, 'right', false, 'at the start, away from the right door');
    tapHand(game, 'right');
    tapDoor(game, 'right');
    game.run(2 * DOOR_TIME_MS);
    expect(roomsOpened(game), 'rooms opened away from the door').toEqual([]);

    walk(game, 'right');
    expectHandOnDoor(game, 'right', 'the kitchen');
    walk(game, 'left');
    expectHandButton(game, 'right', false, 'after a walk to the left');
  });

  it('opens the right door of the kitchen, and the corridor within a second, with the character beside its left door (TECH-122 AC2)', () => {
    const taps: readonly ((game: Game) => void)[] = [(game) => tapHand(game, 'right'), (game) => tapDoor(game, 'right')];
    for (const tap of taps) {
      const game = openGame(player(), IPAD_LANDSCAPE, KITCHEN_IN_KIMONO);
      walk(game, 'right');
      expectHandButton(game, 'right', true, 'at the right door of the kitchen');

      tap(game);
      game.run(FRAME_MS);

      expect(game.pictures(DOOR_OPEN), 'the open door').toEqual([doorAt(game, 'right', 'the kitchen')]);
      expect(game.pictures(DOOR), 'the closed door').toEqual([doorAt(game, 'left', 'the kitchen')]);
      game.run(DOOR_TIME_MS);
      expect(roomOf(game), 'the room behind the right door').toBe('corridor');
      expectBesideDoor(game, 'left', 'the corridor');
    }
  });

  it('opens the corridor once after several taps at the right door of the kitchen, and the player stays there (TECH-122 AC2)', () => {
    const game = openGame(player(), IPAD_LANDSCAPE, KITCHEN_IN_KIMONO);
    walk(game, 'right');

    for (let tap = 0; tap < 20; tap += 1) {
      tapHand(game, 'right');
      tapHand(game, 'right');
      game.run(100);
    }

    expect(roomsOpened(game), 'rooms opened').toEqual(['corridor']);
    expect(roomOf(game), 'the room at the end').toBe('corridor');
  });

  it('leaves the character beside the door it came through, on the way to the corridor and back (TECH-122 AC4)', () => {
    expectTrip(openGame(player(), IPAD_LANDSCAPE, KITCHEN_IN_KIMONO), 'a grown-up', CORRIDOR_TRIP);
  });

  it('leaves a child and a grown-up beside the doors of the corridor and the kitchen in every window shape (TECH-122 AC4)', () => {
    for (const size of EVERY_WINDOW) {
      for (const age of [CHILD_AGE, ADULT_AGE]) {
        expectTrip(openGame(player(age), size, KITCHEN_IN_KIMONO), `age ${age}`, CORRIDOR_TRIP);
      }
    }
  });

  it('leaves the character beside the door it came through, on the way to the kitchen and back (TECH-120 AC7)', () => {
    expectTrip(openGame(player(), IPAD_LANDSCAPE), 'a grown-up');
  });

  it('leaves a child and a grown-up beside the door in every window shape (TECH-120 AC7)', () => {
    for (const size of EVERY_WINDOW) {
      for (const age of [CHILD_AGE, ADULT_AGE]) {
        expectTrip(openGame(player(age), size), `age ${age}`);
      }
    }
  });

  it('opens the kitchen once after several taps at the right door of the hall, and the player stays there (TECH-120 AC7)', () => {
    const game = openGame(player(), IPAD_LANDSCAPE, { room: 'hall' });
    walk(game, 'right');

    for (let tap = 0; tap < 4; tap += 1) {
      tapHand(game, 'right');
      tapHand(game, 'right');
      game.run(100);
    }
    for (let tap = 0; tap < 20; tap += 1) {
      game.run(100);
      tapHand(game, 'right');
    }

    expect(roomsOpened(game), 'rooms opened').toEqual(['kitchen']);
    expect(roomOf(game), 'the room at the end').toBe('kitchen');
  });

  it('is hidden when the character comes into the hall and shows at its door, for a child and a grown-up in every window shape (AC3)', () => {
    for (const size of EVERY_WINDOW) {
      for (const age of [CHILD_AGE, ADULT_AGE]) {
        const game = openGame(player(age), size, { room: 'hall' });

        for (const end of ['left', 'right'] as const) {
          expectHandButton(game, end, false, `age ${age}, at the start in the hall`);
        }
        for (const end of ['right', 'left'] as const) {
          walk(game, end);
          expectHandButton(game, end, true, `age ${age}, at the ${end} door of the hall`);
        }
      }
    }
  });
});

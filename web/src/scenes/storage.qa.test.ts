import { describe, expect, it, vi } from 'vitest';

import {
  BEDSIDE_TABLE,
  BEDSIDE_TABLE_OPEN,
  GIRL,
  GIRL_MOVING_FRONT,
  GIRL_MOVING_SIDE,
  GIRL_SITTING,
  KIMONO,
  KITCHEN_BASE_CABINET_OPEN,
  KITCHEN_FURNITURE,
  KITCHEN_WALL_CABINET_OPEN,
  MUG,
  PLATE,
  SOFA,
} from '../assets';
import type { Character, Kimono } from '../character';
import { kitchenLayout } from './kitchen';
import type { CabinetPart } from './storage';
import { type Box as ThingBox, type ButtonName, buttonLayout, type ButtonPlace, type HandPart, handPlace, roomLayout, type RoomName, TrainingScene } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const CHARACTER_KEY = 'character';
const ROOM_WIDTH = 800;
const ROOM_HEIGHT = 600;
const FURNITURE_WIDTH = 460;
// in the 400x400 frame of a person the drawing is 240 wide
const DRAWN_WIDTH_SHARE = 240 / 400;
// in pixels, and smaller with the room in a window smaller than 800x600
const HAND_RADIUS = 30;
// from the middle of the character to the middle of the hand, in the 800x600 room
const HAND_REACH = 75;
const TOLERANCE = 0.5;
const FRAME_MS = 16;
const FINGER = { id: 1, pointerId: 11 };

// longer than a walk through the widest window, in frames that keep the test fast
const LONG_WALK_MS = 30_000;
const LONG_FRAME_MS = 50;
const SHORT_MS = 300;
const IN_AIR_MS = 160;
const JUMP_MS = 2_000;
// longer than the door takes to open
const DOOR_TIME_MS = 1_000;

const CHILD_AGE = 3;
const ADULT_AGE = 30;
const WHITE = 0xffffff;

type WindowSize = { readonly width: number; readonly height: number };
type Point = { readonly x: number; readonly y: number };
type Picture = { readonly key: string; readonly url: string };
type RoomData = NonNullable<Parameters<TrainingScene['create']>[0]>;
// a thing that the character carries
type Item = 'plate' | 'mug';
type Part = HandPart | CabinetPart | Item;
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
  readonly listeners: Listener[];
};

type Game = {
  // what the player sees, back to front
  readonly shown: () => readonly Shown[];
  readonly pictures: (picture: Picture) => readonly Shown[];
  readonly window: () => WindowSize;
  readonly run: (ms: number, frameMs?: number) => void;
  readonly tap: (place: Point) => void;
  readonly press: (name: ButtonName) => void;
  readonly lift: (name: ButtonName) => void;
  readonly resize: (size: WindowSize) => void;
  // another screen starts this one
  readonly start: (data: RoomData) => void;
  readonly data: () => RoomData;
};

const IPAD_LANDSCAPE: WindowSize = { width: 1180, height: 820 };
const IPAD_PORTRAIT: WindowSize = { width: 820, height: 1180 };
const LANDSCAPE_DESKTOP: WindowSize = { width: 1280, height: 720 };
const VERY_WIDE: WindowSize = { width: 3840, height: 480 };
const VERY_TALL: WindowSize = { width: 320, height: 2160 };
const WIDE: WindowSize = { width: 2400, height: 800 };

const CABINETS: readonly CabinetPart[] = ['wallCabinet', 'baseCabinet'];
const KITCHEN_PARTS: readonly Part[] = ['leftDoor', 'wallCabinet', 'baseCabinet', 'plate', 'mug'];
// the other things of the kitchen with a hand: they have their own tests
const OTHER_KITCHEN_PARTS = [
  'fridge',
  'stove',
  'sink',
  'chair1',
  'chair2',
  'chair3',
  'pasta',
  'apple',
  'milk',
  'cookies',
  'jam',
  'pie',
  'cookedPasta',
] as const satisfies readonly Parameters<typeof handPlace>[0][];
const BEDROOM_PARTS: readonly Part[] = ['door', 'bed', 'bedsideTable'];

// in the 460x310 picture of the kitchen furniture
const CABINET_BOXES: Readonly<Record<CabinetPart, ThingBox>> = {
  wallCabinet: { x: 252, y: 6, width: 204, height: 92 },
  baseCabinet: { x: 236, y: 170, width: 220, height: 126 },
};
const OPEN_PICTURES: Readonly<Record<CabinetPart, Picture>> = { wallCabinet: KITCHEN_WALL_CABINET_OPEN, baseCabinet: KITCHEN_BASE_CABINET_OPEN };
const ITEM_PICTURES: Readonly<Record<Item, Picture>> = { plate: PLATE, mug: MUG };
const HOLDERS: Readonly<Record<Item, CabinetPart>> = { plate: 'wallCabinet', mug: 'baseCabinet' };
const KIMONOS: readonly Kimono[] = ['white', 'blue', 'none'];
const BODY_URLS: readonly string[] = [GIRL, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE, GIRL_SITTING].map(({ url }) => url);

function player({ age = ADULT_AGE, kimono = 'white' }: { readonly age?: number; readonly kimono?: Kimono } = {}): Character {
  return { gender: 'girl', name: 'Nika', age, belt: 'white', floor: 1, kimono, pet: 'none' };
}

// any method this test does not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

// a picture or a shape as in Phaser: its origin is the middle, a scale multiplies its own size, and a new texture keeps the scale
function gameObject(shown: Shown, sizes: ReadonlyMap<string, WindowSize>, remove: () => void): object {
  const { displayWidth: startWidth, displayHeight: startHeight } = shown;
  const ownSize = (key: string): WindowSize => sizes.get(key) ?? { width: startWidth, height: startHeight };
  const set = (changes: Partial<Shown>): object => Object.assign(shown, changes) && self;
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
      setVisible: (visible: boolean) => set({ visible }),
      setInteractive: () => set({ interactive: true }),
      disableInteractive: () => set({ interactive: false }),
      setTexture: (key: string) => {
        const now = ownSize(shown.key);
        const next = ownSize(key);
        return set({ key, displayWidth: (shown.displayWidth * next.width) / now.width, displayHeight: (shown.displayHeight * next.height) / now.height });
      },
      on: (event: string, handler: Handler, context?: unknown) => shown.listeners.push({ event, handler, context }) && self,
      destroy: remove,
    }),
  );
  return self;
}

// the training screen as Phaser runs it: a restart takes effect after the frame, and gives its data to the screen
function openGame(character: Character, size: WindowSize, first: RoomData): Game {
  const scene = new TrainingScene();
  const urls = new Map<string, string>();
  const sizes = new Map<string, WindowSize>();
  let data = first;
  let restarting = false;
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
      scene: withFallback({
        restart: (next?: RoomData) => {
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
    data: () => data,
    shown: visible,
    pictures: ({ url }) => visible().filter(({ kind, key }) => kind === 'image' && url !== '' && urls.get(key) === url),
    window: () => ({ width: scale.width, height: scale.height }),
    run: (ms, frameMs = FRAME_MS) => {
      for (let passed = 0; passed < ms; passed += frameMs) {
        now += frameMs;
        scene.update(now, frameMs);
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
    start: (next) => {
      data = next;
      reopen();
    },
  };
}

function boxOf({ x, y, originX, originY, displayWidth: width, displayHeight: height }: Shown): ThingBox {
  return { x: x - originX * width, y: y - originY * height, width, height };
}

function isInside({ x, y }: Point, box: ThingBox): boolean {
  return x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height;
}

function middleOf(shown: Shown): Point {
  const { x, y, width, height } = boxOf(shown);
  return { x: x + width / 2, y: y + height / 2 };
}

function covers(shown: Shown, place: Point): boolean {
  return shown.kind === 'image' ? isInside(place, boxOf(shown)) : Math.hypot(place.x - shown.x, place.y - shown.y) <= shown.displayWidth / 2;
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
  expect(found, `${label}: one picture "${picture.key}"`).toHaveLength(1);
  if (shown === undefined) {
    throw new Error(`${label}: no picture "${picture.key}"`);
  }
  return shown;
}

function bodyOf(game: Game): Shown {
  const body = BODY_URLS.flatMap((url) => game.pictures({ key: 'body', url }))[0];
  expect(body, 'the character in the room').toBeDefined();
  if (body === undefined) {
    throw new Error('no character in the room');
  }
  return body;
}

function openKitchen({ age = ADULT_AGE, size = IPAD_LANDSCAPE }: { readonly age?: number; readonly size?: WindowSize } = {}): Game {
  return openGame(player({ age }), size, { room: 'kitchen' });
}

function openBedroom(kimono: Kimono = 'white'): Game {
  return openGame(player({ kimono }), IPAD_LANDSCAPE, { room: 'bedroom' });
}

function hold(game: Game, name: ButtonName, ms: number, frameMs = FRAME_MS): void {
  game.press(name);
  game.run(ms, frameMs);
  game.lift(name);
  game.run(FRAME_MS);
}

function walk(game: Game, name: 'left' | 'right'): void {
  hold(game, name, LONG_WALK_MS, LONG_FRAME_MS);
}

function tapHand(game: Game, part: Part): void {
  const { width, height } = game.window();
  game.tap(handPlace(part, width, height));
  game.run(FRAME_MS);
}

// the middle of the character, from the left edge of the window
function personX(game: Game): number {
  const { x, width } = boxOf(bodyOf(game));
  return x + width / 2;
}

// from the left door to between the hands of the cabinets and of their things, where all four show
function goToCabinets(game: Game): void {
  const { width, height } = game.window();
  const hands = (['wallCabinet', 'baseCabinet', 'plate', 'mug'] as const).map((part) => handPlace(part, width, height).x);
  const middle = (Math.min(...hands) + Math.max(...hands)) / 2;
  walk(game, 'left');
  for (let step = 0; step < 1_000 && personX(game) < middle; step += 1) {
    hold(game, 'right', FRAME_MS);
  }
}

// walks to the door and through it
function leaveBy(game: Game, door: 'leftDoor' | 'door', landmark: Picture): void {
  walk(game, door === 'leftDoor' ? 'left' : 'right');
  tapHand(game, door);
  game.run(DOOR_TIME_MS);
  only(game, landmark, `the room behind the ${door}`);
}

function cabinetBoxOf(game: Game, part: CabinetPart): ThingBox {
  const furniture = boxOf(only(game, KITCHEN_FURNITURE, 'the kitchen'));
  const scale = furniture.width / FURNITURE_WIDTH;
  const { x, y, width, height } = CABINET_BOXES[part];
  return { x: furniture.x + scale * x, y: furniture.y + scale * y, width: scale * width, height: scale * height };
}

function holderBoxOf(game: Game, item: Item): ThingBox {
  return cabinetBoxOf(game, HOLDERS[item]);
}

// the things of the list whose hand shows; a round button in an unknown place is named by its place
function handsOf(game: Game, parts: readonly Part[]): readonly string[] {
  const { width, height } = game.window();
  const isAt = (shown: Shown, { x, y, radius }: ButtonPlace): boolean =>
    Math.hypot(shown.x - x, shown.y - y) <= TOLERANCE && Math.abs(shown.displayWidth - 2 * radius) <= TOLERANCE;
  const buttons = Object.values(buttonLayout(width, height));
  const others: readonly Parameters<typeof handPlace>[0][] = ['leftDoor', 'door', ...(parts === KITCHEN_PARTS ? OTHER_KITCHEN_PARTS : [])];
  return game
    .shown()
    .filter((shown) => shown.kind === 'circle' && shown.interactive && !buttons.some((place) => isAt(shown, place)))
    .map((circle) => [...parts, ...others].find((part) => isAt(circle, handPlace(part, width, height))) ?? `button at ${circle.x}, ${circle.y}`)
    .filter((name) => !others.some((other) => other === name))
    .sort();
}

function expectHands(game: Game, parts: readonly Part[], expected: readonly Part[], label: string): void {
  expect(handsOf(game, parts), `${label}: hands, without the doors and the other things`).toEqual([...expected].sort());
}

// undefined while the character is at the limit of one
function cabinetsInReach(game: Game): readonly CabinetPart[] | undefined {
  const { width, height } = game.window();
  const reach = HAND_REACH * scaleOf({ width, height });
  const hands = CABINETS.map((part) => ({ part, away: Math.abs(personX(game) - handPlace(part, width, height).x) }));
  if (hands.some(({ away }) => Math.abs(away - reach) <= TOLERANCE)) {
    return undefined;
  }
  return hands.filter(({ away }) => away < reach).map(({ part }) => part);
}

function expectHandsOnWalk(age: number, steps: number): void {
  const game = openKitchen({ age, size: WIDE });
  const reached: string[] = [];
  walk(game, 'left');
  for (let step = 0; step < steps; step += 1) {
    const parts = cabinetsInReach(game);
    if (parts !== undefined) {
      expectHands(game, KITCHEN_PARTS, parts, `age ${age}, step ${step}`);
      reached.push(parts.length === 0 ? 'none' : parts.length === CABINETS.length ? 'both' : 'one');
    }
    hold(game, 'right', LONG_FRAME_MS, LONG_FRAME_MS);
  }
  expect(reached[0], `age ${age}: cabinets at the left edge`).toBe('none');
  expect(reached, `age ${age}: cabinets on the way`).toContain('both');
  expect(reached.at(-1), `age ${age}: cabinets at the right edge`).toBe('none');
}

function expectCabinet(game: Game, part: CabinetPart, isOpen: boolean, label: string): void {
  const picture = OPEN_PICTURES[part];
  only(game, KITCHEN_FURNITURE, label);
  if (!isOpen) {
    expect(game.pictures(picture), `${label}: the ${part} is closed`).toEqual([]);
    return;
  }
  const shown = only(game, picture, `${label}: the ${part} is open`);
  const box = cabinetBoxOf(game, part);
  const actual = boxOf(shown);
  for (const side of ['x', 'y', 'width', 'height'] as const) {
    expectNear(actual[side], box[side], `${label}: ${side} of the open ${part}`);
  }
  const order = game.shown();
  expect(order.indexOf(shown), `${label}: the open ${part} over the furniture`).toBeGreaterThan(order.indexOf(only(game, KITCHEN_FURNITURE, label)));
  expect(order.indexOf(shown), `${label}: the open ${part} behind the character`).toBeLessThan(order.indexOf(bodyOf(game)));
}

function expectInPlace(game: Game, item: Item, label: string): Point {
  const shown = only(game, ITEM_PICTURES[item], label);
  const middle = middleOf(shown);
  const order = game.shown();
  expect(isInside(middle, holderBoxOf(game, item)), `${label}: the ${item} in the ${HOLDERS[item]}`).toBe(true);
  expect(order.indexOf(shown), `${label}: the ${item} behind the character`).toBeLessThan(order.indexOf(bodyOf(game)));
  return middle;
}

// where the picture of a thing is, as a share of its cabinet
function shareOfCabinet(game: Game, item: 'plate' | 'mug', label: string): ThingBox {
  const { x, y, width, height } = boxOf(only(game, ITEM_PICTURES[item], label));
  const box = holderBoxOf(game, item);
  return { x: (x - box.x) / box.width, y: (y - box.y) / box.height, width: width / box.width, height: height / box.height };
}

function expectNotShown(game: Game, item: Item, label: string): void {
  expect(game.pictures(ITEM_PICTURES[item]), `${label}: the ${item}`).toEqual([]);
}

// one picture of the thing, in the frame of the character and behind the buttons
function expectInHand(game: Game, item: Item, label: string): Point {
  const shown = only(game, ITEM_PICTURES[item], label);
  const order = game.shown();
  const middle = middleOf(shown);
  expect(isInside(middle, boxOf(bodyOf(game))), `${label}: the ${item} at the character`).toBe(true);
  expect(order.indexOf(shown), `${label}: the ${item} behind the buttons`).toBeLessThan(order.findIndex(({ kind }) => kind === 'circle'));
  return middle;
}

// a thing that only lies behind the character does not move with it
function expectCarried(game: Game, item: Item, away: 'left' | 'right', label: string): void {
  const start = expectInHand(game, item, `${label}, before a walk`);
  hold(game, away, SHORT_MS);
  const end = expectInHand(game, item, `${label}, after a walk to the ${away}`);
  expect(away === 'left' ? start.x - end.x : end.x - start.x, `${label}: way of the ${item} to the ${away}`).toBeGreaterThan(1);
}

// every hand whole in the window, on its thing, and apart from every other hand and button
function expectHandPlaces(size: WindowSize): void {
  const { width, height } = size;
  const bedroom = roomLayout(width, height);
  const kitchen = kitchenLayout(width, height);
  const scale = scaleOf(size);
  const cabinet = (part: CabinetPart): ThingBox => {
    const box = CABINET_BOXES[part];
    return { x: kitchen.furniture.x + scale * box.x, y: kitchen.furniture.y + scale * box.y, width: scale * box.width, height: scale * box.height };
  };
  const boxes: Partial<Record<Part, ThingBox>> = {
    ...bedroom,
    leftDoor: kitchen.leftDoor,
    wallCabinet: cabinet('wallCabinet'),
    plate: cabinet('wallCabinet'),
    baseCabinet: cabinet('baseCabinet'),
    mug: cabinet('baseCabinet'),
  };
  const buttons = Object.entries(buttonLayout(width, height)).map(([name, place]) => ({ name, ...place }));
  for (const parts of [BEDROOM_PARTS, KITCHEN_PARTS]) {
    const hands = parts.map((part) => ({ name: part, ...handPlace(part, width, height) }));
    for (const { name, x, y, radius } of hands) {
      const label = `${width}x${height}, hand of the ${name}`;
      expectNear(radius, HAND_RADIUS * Math.min(scale, 1), `${label}: radius`);
      expect(x - radius, `${label}: left edge`).toBeGreaterThanOrEqual(0);
      expect(y - radius, `${label}: top edge`).toBeGreaterThanOrEqual(0);
      expect(x + radius, `${label}: right edge`).toBeLessThanOrEqual(width);
      expect(y + radius, `${label}: bottom edge`).toBeLessThanOrEqual(height);
      const box = boxes[name];
      expect(box !== undefined && isInside({ x, y }, box), `${label}: on its thing`).toBe(true);
      for (const other of [...hands, ...buttons].filter((place) => place.name !== name)) {
        expect(Math.hypot(x - other.x, y - other.y), `${label}: clear of "${other.name}"`).toBeGreaterThanOrEqual(radius + other.radius);
      }
    }
  }
}

describe('the kitchen cabinets', () => {
  it('show a hand each in every step of a walk, only while the character is at them (AC1)', () => {
    expectHandsOnWalk(ADULT_AGE, 250);
  });

  it('show their hands to a child of 3, which is narrow, only while it is at them (AC1)', () => {
    expectHandsOnWalk(CHILD_AGE, 400);
  });

  it('open on their own hand, with a plate in the wall cabinet and a mug in the other, and close on the next tap (AC2)', () => {
    const game = openKitchen();
    goToCabinets(game);

    for (const [part, item, other, otherItem] of [
      ['wallCabinet', 'plate', 'baseCabinet', 'mug'],
      ['baseCabinet', 'mug', 'wallCabinet', 'plate'],
    ] as const) {
      expectCabinet(game, part, false, 'before the first tap');
      expectNotShown(game, item, 'before the first tap');

      tapHand(game, part);
      expectCabinet(game, part, true, 'after the first tap');
      expectInPlace(game, item, 'after the first tap');
      expectCabinet(game, other, false, `with the ${part} open`);
      expectNotShown(game, otherItem, `with the ${part} open`);

      tapHand(game, part);
      expectCabinet(game, part, false, 'after the second tap');
      expectNotShown(game, item, 'after the second tap');
    }
  });

  it('react to no tap from far away, stay open while the character walks away, and are closed when it comes back from the hall (AC2)', () => {
    const game = openKitchen();
    tapHand(game, 'wallCabinet');
    expectCabinet(game, 'wallCabinet', false, 'a tap from the door');

    goToCabinets(game);
    tapHand(game, 'wallCabinet');
    expectCabinet(game, 'wallCabinet', true, 'a tap at it');
    walk(game, 'left');
    tapHand(game, 'wallCabinet');
    expectCabinet(game, 'wallCabinet', true, 'a second tap from the door');

    leaveBy(game, 'leftDoor', SOFA);
    leaveBy(game, 'door', KITCHEN_FURNITURE);
    expectCabinet(game, 'wallCabinet', false, 'back from the hall');
  });
});

describe('the bedside table', () => {
  it('opens and closes with no uniform in it, for each kimono of the player (TECH-128 AC1)', () => {
    for (const kimono of KIMONOS) {
      const game = openBedroom(kimono);
      walk(game, 'left');

      tapHand(game, 'bedsideTable');
      only(game, BEDSIDE_TABLE_OPEN, `${kimono}: the open table`);
      expect(game.pictures(KIMONO), `${kimono}: uniforms in the open table`).toEqual([]);
      expect(handsOf(game, BEDROOM_PARTS), `${kimono}: the open table hand`).toContain('bedsideTable');

      tapHand(game, 'bedsideTable');
      only(game, BEDSIDE_TABLE, `${kimono}: the closed table`);
      expect(game.pictures(BEDSIDE_TABLE_OPEN), `${kimono}: the table closed again`).toEqual([]);
    }
  });

  it('gives the character nothing on a tap where the uniform was, right of the middle of the table (TECH-128 AC1)', () => {
    const game = openBedroom('blue');
    const { width, height } = game.window();
    const table = roomLayout(width, height).bedsideTable;
    walk(game, 'left');
    tapHand(game, 'bedsideTable');

    for (const [across, down] of [
      [0.82, 0.15],
      [0.68, 0.17],
    ] as const) {
      // where the hand of the table covers it, a tap closes the table and the next one opens it
      for (let tap = 0; tap < 2; tap += 1) {
        game.tap({ x: table.x + across * table.width, y: table.y + down * table.height });
        game.run(FRAME_MS);
        hold(game, 'right', SHORT_MS);
        expect(game.pictures(KIMONO), 'uniforms in the room').toEqual([]);
        walk(game, 'left');
      }
    }
  });
});

describe('the hand of a thing', () => {
  it('lies on the plate and the mug in open furniture, and a tap gives the thing to the character (AC4)', () => {
    for (const item of ['plate', 'mug'] as const) {
      const game = openKitchen();
      goToCabinets(game);
      tapHand(game, HOLDERS[item]);
      expectHands(game, KITCHEN_PARTS, [...CABINETS, item], `the ${item} in open furniture`);
      const place = expectInPlace(game, item, 'before the tap');
      const hand = handPlace(item, IPAD_LANDSCAPE.width, IPAD_LANDSCAPE.height);
      expect(Math.hypot(hand.x - place.x, hand.y - place.y), `the hand on the ${item}`).toBeLessThanOrEqual(hand.radius);

      tapHand(game, item);

      const carried = expectInHand(game, item, 'after the tap');
      expect(Math.hypot(carried.x - place.x, carried.y - place.y), `the ${item} out of its place`).toBeGreaterThan(TOLERANCE);
      expectHands(game, KITCHEN_PARTS, [...CABINETS, item], `the ${item} in the hand`);
      expectCarried(game, item, 'left', 'after the tap');
    }
  });

  it('goes away, and takes nothing, with the furniture closed and from far away (AC4)', () => {
    const game = openKitchen();
    goToCabinets(game);
    tapHand(game, 'plate');
    expectHands(game, KITCHEN_PARTS, CABINETS, 'cabinet closed');
    expectNotShown(game, 'plate', 'cabinet closed');

    tapHand(game, 'wallCabinet');
    expectHands(game, KITCHEN_PARTS, [...CABINETS, 'plate'], 'cabinet open');
    const place = expectInPlace(game, 'plate', 'cabinet open');

    walk(game, 'left');
    tapHand(game, 'plate');
    expect(handsOf(game, KITCHEN_PARTS), 'hands far away').not.toContain('plate');
    expect(expectInPlace(game, 'plate', 'far away'), 'place of the plate').toEqual(place);
  });
});

describe('a carried thing', () => {
  it('stays in the hand in each step of a walk, in a jump and in the next rooms (AC5)', () => {
    const game = openKitchen();
    goToCabinets(game);
    tapHand(game, 'wallCabinet');
    tapHand(game, 'plate');

    game.press('left');
    for (let step = 0; step < 30; step += 1) {
      game.run(LONG_FRAME_MS, LONG_FRAME_MS);
      expectInHand(game, 'plate', `step ${step} to the left`);
    }
    game.lift('left');
    game.run(FRAME_MS);

    const standing = expectInHand(game, 'plate', 'standing');
    hold(game, 'up', IN_AIR_MS);
    expect(expectInHand(game, 'plate', 'in the air').y, 'height of the plate in the air').toBeLessThan(standing.y - 1);
    game.run(JUMP_MS);
    expect(expectInHand(game, 'plate', 'after the jump'), 'the plate after the jump').toEqual(standing);

    leaveBy(game, 'leftDoor', SOFA);
    expectCarried(game, 'plate', 'left', 'in the hall');
    leaveBy(game, 'leftDoor', BEDSIDE_TABLE);
    expectCarried(game, 'plate', 'left', "in the player's room");
  });

  it('follows the character through resizes, is not in the cabinet a second time, and is absent in an explicit fresh room start (AC5)', () => {
    const game = openKitchen();
    goToCabinets(game);
    tapHand(game, 'wallCabinet');
    tapHand(game, 'plate');
    for (const size of [IPAD_PORTRAIT, VERY_WIDE, VERY_TALL, IPAD_LANDSCAPE]) {
      game.resize(size);
      expectInHand(game, 'plate', `${size.width}x${size.height}`);
    }

    leaveBy(game, 'leftDoor', SOFA);
    leaveBy(game, 'door', KITCHEN_FURNITURE);
    goToCabinets(game);
    tapHand(game, 'wallCabinet');
    expectCabinet(game, 'wallCabinet', true, 'back in the kitchen');
    expectCarried(game, 'plate', 'left', 'back in the kitchen');

    game.start({ room: 'bedroom' });
    game.run(FRAME_MS);
    expectNotShown(game, 'plate', 'a fresh start without carried or inventory input');
  });

  it('goes back only on an explicit source tap and stays owned when another thing is taken (AC6)', () => {
    const game = openKitchen();
    goToCabinets(game);
    tapHand(game, 'wallCabinet');
    tapHand(game, 'baseCabinet');
    const plate = expectInPlace(game, 'plate', 'at first');
    const mug = expectInPlace(game, 'mug', 'at first');

    tapHand(game, 'plate');
    expect(expectInHand(game, 'plate', 'taken'), 'the plate in the hand').not.toEqual(plate);
    tapHand(game, 'plate');
    expect(expectInPlace(game, 'plate', 'put back'), 'place of the plate').toEqual(plate);

    tapHand(game, 'plate');
    tapHand(game, 'mug');
    expect(game.pictures(PLATE).filter((shown) => isInside(middleOf(shown), holderBoxOf(game, 'plate'))), 'the owned plate must not reappear in its cabinet').toEqual([]);
    expect(expectInHand(game, 'mug', 'after the swap'), 'the mug in the hand').not.toEqual(mug);
    expectCarried(game, 'mug', 'left', 'after the swap');
    leaveBy(game, 'leftDoor', SOFA);
    expect(game.data().inventory?.slots.map((entry) => entry?.item)).toEqual(['plate', 'mug', undefined, undefined]);
  });

  it('from another room stays owned when the character returns and takes another thing (AC6)', () => {
    const game = openKitchen();
    goToCabinets(game);
    tapHand(game, 'wallCabinet');
    tapHand(game, 'plate');
    leaveBy(game, 'leftDoor', SOFA);
    leaveBy(game, 'door', KITCHEN_FURNITURE);
    goToCabinets(game);
    expectInHand(game, 'plate', 'back in the kitchen');

    tapHand(game, 'baseCabinet');
    tapHand(game, 'mug');
    tapHand(game, 'wallCabinet');
    expect(game.pictures(PLATE).filter((shown) => isInside(middleOf(shown), holderBoxOf(game, 'plate'))), 'the owned plate must not reappear after travel').toEqual([]);

    leaveBy(game, 'leftDoor', SOFA);
    expect(game.data().inventory?.slots.map((entry) => entry?.item)).toEqual(['plate', 'mug', undefined, undefined]);
    expectInHand(game, 'mug', 'in the hall');
  });
});

describe("the hands of the player's room and the kitchen", () => {
  it('are whole and clear of each other and of the buttons on an iPad (AC7)', () => {
    expectHandPlaces(IPAD_LANDSCAPE);
  });

  it('are whole and clear of each other and of the buttons in every other window shape (AC7)', () => {
    for (const size of [IPAD_PORTRAIT, LANDSCAPE_DESKTOP, WIDE, VERY_WIDE, VERY_TALL]) {
      expectHandPlaces(size);
    }
  });

  it('stay on the open cabinets and their things each time the window turns (AC7)', () => {
    const game = openKitchen();
    goToCabinets(game);
    tapHand(game, 'wallCabinet');
    tapHand(game, 'baseCabinet');
    tapHand(game, 'plate');
    const mug = shareOfCabinet(game, 'mug', 'before a turn');

    for (const size of [IPAD_PORTRAIT, LANDSCAPE_DESKTOP, VERY_TALL, IPAD_LANDSCAPE]) {
      game.resize(size);
      goToCabinets(game);

      const label = `${size.width}x${size.height}`;
      expectCabinet(game, 'wallCabinet', true, label);
      expectCabinet(game, 'baseCabinet', true, label);
      expectInPlace(game, 'mug', label);
      const turned = shareOfCabinet(game, 'mug', label);
      for (const side of ['x', 'y', 'width', 'height'] as const) {
        expect(turned[side], `${label}: ${side} of the mug in the cabinet`).toBeCloseTo(mug[side], 3);
      }
      const parts = ['wallCabinet', 'plate', 'baseCabinet', 'mug'] as const;
      expectHands(game, KITCHEN_PARTS, parts, label);
      for (const part of parts) {
        const { x, y } = handPlace(part, size.width, size.height);
        const icons = game.shown().filter((shown) => shown.kind === 'graphics' && Math.hypot(shown.x - x, shown.y - y) <= TOLERANCE);
        expect(icons, `${label}: the drawing of the hand of the ${part}`).toHaveLength(1);
      }
    }
  });
});

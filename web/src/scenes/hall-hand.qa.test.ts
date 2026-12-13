import { describe, expect, it, vi } from 'vitest';
import { inventoryLayout } from './inventory-bar';
import { nativeHud } from '../qa/school98/native-hud';

import {
  BED,
  BED_BLANKET,
  BED_BOY,
  BED_BOY_BLANKET,
  BED_GIRL,
  BED_GIRL_BLANKET,
  BEDSIDE_TABLE,
  BEDSIDE_TABLE_OPEN,
  BOY,
  BOY_HOME_CLOTHES,
  BOY_HOME_CLOTHES_SITTING,
  BOY_SITTING,
  DOOR,
  DOOR_OPEN,
  EMBLEM,
  GIRL,
  GIRL_HOME_CLOTHES,
  GIRL_HOME_CLOTHES_SITTING,
  GIRL_SITTING,
  HALL_WALLPAPER,
  HEART,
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
import type { Character, Gender, Pet } from '../character';
import { hallLayout } from './hall';
import { type Box as ThingBox, type ButtonName, buttonLayout, type ButtonPlace, type HandPart, handPlace, type RoomName, TrainingScene } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const CHARACTER_KEY = 'character';
const ROOM_WIDTH = 800;
const ROOM_HEIGHT = 600;
// in the 400x400 frame of a person the drawing is 240 wide
const DRAWN_WIDTH_SHARE = 240 / 400;
const TOLERANCE = 0.5;
const FRAME_MS = 16;
const FINGER = { id: 1, pointerId: 11 };

// longer than a walk through the widest window, in frames that keep the test fast
const LONG_WALK_MS = 30_000;
const LONG_FRAME_MS = 50;
// longer than the door takes to open
const DOOR_TIME_MS = 1_000;

// in pixels, and smaller with the room in a window smaller than 800x600
const HAND_RADIUS = 30;
// from the middle of the character to the middle of the hand, in the 800x600 room
const HAND_REACH = 75;

const SHAPES = ['fillCircle', 'fillEllipse', 'fillRoundedRect', 'fillPath', 'lineBetween'];

const CHILD_AGE = 3;
const ADULT_AGE = 30;

type WindowSize = { readonly width: number; readonly height: number };
type Point = { readonly x: number; readonly y: number };
type Box = { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
type Picture = { readonly key: string; readonly url: string };
type Texture = { readonly url: string; readonly width: number; readonly height: number };
type RoomData = { readonly room?: RoomName };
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
  // in degrees, clockwise around the origin
  angle: number;
  isCropped: boolean;
  isFlipped: boolean;
  depth: number;
  alpha: number;
  // how many shapes a drawing holds
  shapes: number;
  tint: number | undefined;
  visible: boolean;
  interactive: boolean;
  readonly listeners: Listener[];
};

type Game = {
  // what the player sees, back to front
  readonly shown: () => readonly Shown[];
  readonly restarts: readonly (RoomData | undefined)[];
  // the other screens that the room opened
  readonly opened: readonly string[];
  readonly textureOf: (shown: Shown) => Texture | undefined;
  readonly pictures: (picture: Picture) => readonly Shown[];
  readonly person: () => readonly Shown[];
  readonly room: () => RoomName;
  readonly window: () => WindowSize;
  readonly run: (ms: number, frameMs?: number) => void;
  readonly tap: (place: Point) => void;
  readonly press: (name: ButtonName) => void;
  readonly lift: (name: ButtonName) => void;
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
const WIDE: WindowSize = { width: 2400, height: 800 };
const EVERY_WINDOW = [IPAD_LANDSCAPE, IPAD_PORTRAIT, FOUR_TO_THREE, LANDSCAPE_DESKTOP, VERY_WIDE, VERY_TALL, WIDE];

const ROOM_URLS: ReadonlySet<string> = new Set(
  [
    ROOM_WALLPAPER,
    ROOM_WALLPAPER_BLUE,
    HALL_WALLPAPER,
    ROOM_FLOOR,
    BEDSIDE_TABLE,
    BEDSIDE_TABLE_OPEN,
    BED,
    BED_BOY,
    BED_GIRL,
    BED_BLANKET,
    BED_BOY_BLANKET,
    BED_GIRL_BLANKET,
    EMBLEM,
    SOFA,
    PET_CAT_SITTING,
    PET_DOG_SITTING,
    PET_RABBIT,
    HEART,
    DOOR,
    DOOR_OPEN,
  ].map(({ url }) => url),
);

const HALL_PARTS: readonly HandPart[] = ['leftDoor', 'door', 'sofa', 'pet'];
const BEDROOM_PARTS: readonly HandPart[] = ['door', 'bed', 'bedsideTable'];

const PART_PICTURES: Readonly<Partial<Record<HandPart, readonly Picture[]>>> = {
  leftDoor: [DOOR, DOOR_OPEN],
  door: [DOOR, DOOR_OPEN],
  bed: [BED, BED_BOY, BED_GIRL],
  bedsideTable: [BEDSIDE_TABLE, BEDSIDE_TABLE_OPEN],
  sofa: [SOFA],
  pet: [PET_CAT_SITTING, PET_DOG_SITTING, PET_RABBIT],
};

function player({ gender = 'girl', age = ADULT_AGE, pet = 'none' }: { readonly gender?: Gender; readonly age?: number; readonly pet?: Pet } = {}): Character {
  const answers = { gender, name: 'Nika', age, belt: 'white', floor: 1, kimono: 'white' } as const;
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
function gameObject(shown: Shown, textures: ReadonlyMap<string, Texture>, remove: () => void): object {
  const { displayWidth: diameter, displayHeight } = shown;
  const ownSize = (): WindowSize => textures.get(shown.key) ?? { width: diameter, height: displayHeight };
  const set = (changes: Partial<Shown>): object => Object.assign(shown, changes) && self;
  const self: object = withFallback(
    Object.assign(shown, {
      setOrigin: (originX = 0.5, originY = originX) => set({ originX, originY }),
      setPosition: (x = 0, y = x) => set({ x, y }),
      setX: (x = 0) => set({ x }),
      setY: (y = 0) => set({ y }),
      setDisplaySize: (displayWidth: number, height: number) => set({ displayWidth, displayHeight: height }),
      setScale: (x: number, y = x) => set({ displayWidth: x * ownSize().width, displayHeight: y * ownSize().height }),
      setRadius: (radius: number) => set({ displayWidth: 2 * radius, displayHeight: 2 * radius }),
      setAngle: (angle = 0) => set({ angle }),
      setRotation: (radians = 0) => set({ angle: (radians * 180) / Math.PI }),
      setCrop: (x?: number) => set({ isCropped: x !== undefined }),
      setFlipX: (isFlipped: boolean) => set({ isFlipped }),
      clear: () => set({ shapes: 0 }),
      ...Object.fromEntries(SHAPES.map((shape) => [shape, () => set({ shapes: shown.shapes + 1 })])),
      setDepth: (depth = 0) => set({ depth }),
      setAlpha: (alpha = 1) => set({ alpha }),
      setTint: (tint: number) => set({ tint }),
      setVisible: (visible: boolean) => set({ visible }),
      setInteractive: () => set({ interactive: true }),
      disableInteractive: () => set({ interactive: false }),
      setTexture: (key: string) => {
        const { width, height } = ownSize();
        const next = textures.get(key) ?? { width: 32, height: 32 };
        return set({ key, displayWidth: (shown.displayWidth * next.width) / width, displayHeight: (shown.displayHeight * next.height) / height });
      },
      on: (event: string, handler: Handler, context?: unknown) => shown.listeners.push({ event, handler, context }) && self,
      destroy: remove,
    }),
  );
  return self;
}

// the training screen as Phaser runs it: a restart takes effect after the frame, gives its data to the screen, and no data means the old data
function openGame(character: Character, size: WindowSize, first: RoomData = {}): Game {
  const scene = new TrainingScene();
  let updateHud = (): void => undefined;
  // the setup screen has loaded its small pet pictures before, and Phaser never loads a key twice
  const textures = new Map<string, Texture>([PET_CAT, PET_DOG, PET_RABBIT].map(({ key, url }) => [key, { url, width: 200, height: 200 }]));
  const restarts: (RoomData | undefined)[] = [];
  const opened: string[] = [];
  let data = first;
  let restarting = false;
  let objects: Shown[] = [];
  let resizeListeners: Listener[] = [];
  let sceneListeners: Listener[] = [];
  let now = 1_000;

  const draw = (kind: Shown['kind'], x: number, y: number, width: number, height: number, key = ''): object => {
    const shown: Shown = {
      kind,
      key,
      x,
      y,
      originX: 0.5,
      originY: 0.5,
      displayWidth: width,
      displayHeight: height,
      angle: 0,
      isCropped: false,
      isFlipped: false,
      depth: 0,
      alpha: 1,
      shapes: 0,
      tint: undefined,
      visible: true,
      interactive: false,
      listeners: [],
    };
    objects.push(shown);
    return gameObject(shown, textures, () => {
      objects = objects.filter((other) => other !== shown);
    });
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
          const { width, height } = textures.get(key) ?? { width: 32, height: 32 };
          return draw('image', x, y, width, height, key);
        },
        circle: (x = 0, y = 0, radius = 128) => draw('circle', x, y, 2 * radius, 2 * radius),
        triangle: (x = 0, y = 0) => draw('triangle', x, y, 1, 1),
        graphics: () => draw('graphics', 0, 0, 1, 1),
      }),
      load: withFallback({
        svg: (key: string, url: string, raster?: { readonly width?: number; readonly height?: number }) =>
          textures.set(key, textures.get(key) ?? { url, width: raster?.width ?? 0, height: raster?.height ?? 0 }),
      }),
      input: withFallback({}),
      scene: withFallback({
        start: (key: string) => opened.push(key),
        launch: (key: string) => opened.push(key),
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

  const isSeen = ({ kind, visible: isVisible, alpha, shapes }: Shown): boolean => isVisible && alpha > 0 && (kind !== 'graphics' || shapes > 0);
  const visible = (): readonly Shown[] => objects.filter(isSeen).sort((a, b) => a.depth - b.depth);
  // as in Phaser, only the top object takes a touch, and a hidden one takes none
  const touched = ({ x, y }: Point): Shown | undefined =>
    visible()
      .filter((shown) => shown.interactive && covers(shown, { x, y }))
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
    restarts,
    opened,
    textureOf: ({ key }) => textures.get(key),
    pictures: ({ url }) => visible().filter(({ kind, key }) => kind === 'image' && url !== '' && textures.get(key)?.url === url),
    person: () => visible().filter(({ kind, key }) => kind === 'image' && !ROOM_URLS.has(textures.get(key)?.url ?? '')),
    room: () => (visible().some(({ key }) => textures.get(key)?.url === HALL_WALLPAPER.url) ? 'hall' : 'bedroom'),
    window: () => ({ width: scale.width, height: scale.height }),
    run: (ms, frameMs = FRAME_MS) => {
      for (let passed = 0; passed < ms; passed += frameMs) {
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
    start: (next) => {
      data = next ?? data;
      reopen();
    },
  };
}

// where a point of a picture is on the screen; the point is a share of the width and of the height of the picture
function pointOf({ x, y, originX, originY, displayWidth, displayHeight, angle }: Shown, across: number, down: number): Point {
  const radians = (angle * Math.PI) / 180;
  const right = (across - originX) * displayWidth;
  const below = (down - originY) * displayHeight;
  return { x: x + right * Math.cos(radians) - below * Math.sin(radians), y: y + right * Math.sin(radians) + below * Math.cos(radians) };
}

// of a picture that is not turned
function boxOf(shown: Shown): Box {
  const { x, y } = pointOf(shown, 0, 0);
  return { left: x, top: y, width: shown.displayWidth, height: shown.displayHeight };
}

function covers(shown: Shown, { x, y }: Point): boolean {
  if (shown.kind !== 'image') {
    return Math.hypot(x - shown.x, y - shown.y) <= shown.displayWidth / 2;
  }
  const { left, top, width, height } = boxOf(shown);
  return x >= left && x <= left + width && y >= top && y <= top + height;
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

function expectInBox(shown: Shown, box: Box, label: string): void {
  const actual = boxOf(shown);
  for (const side of ['left', 'top', 'width', 'height'] as const) {
    expectNear(actual[side], box[side], `${label}: ${side}`);
  }
}

// the left and right edge of the drawing of a standing person
function personOf(game: Game): { readonly left: number; readonly right: number } {
  const [body] = game.person();
  expect(body, 'the character in the room').toBeDefined();
  if (body === undefined) {
    throw new Error('no character in the room');
  }
  const { left, width } = boxOf(body);
  const side = (width * (1 - DRAWN_WIDTH_SHARE)) / 2;
  return { left: left + side, right: left + width - side };
}

// everything that the player sees of the character, to compare two moments
function poseOf(game: Game): unknown {
  const round = (value: number): number => Math.round(value * 1_000) / 1_000;
  return game.person().map((shown) => ({
    url: game.textureOf(shown)?.url,
    tint: shown.tint,
    isCropped: shown.isCropped,
    isFlipped: shown.isFlipped,
    corners: [pointOf(shown, 0, 0), pointOf(shown, 1, 1)].map(({ x, y }) => [round(x), round(y)]),
  }));
}

// every picture back to front
function pictureOrder(game: Game): readonly (string | undefined)[] {
  return game.shown().filter(({ kind }) => kind === 'image').map((shown) => game.textureOf(shown)?.url);
}

function hold(game: Game, name: ButtonName, ms: number, frameMs = FRAME_MS): void {
  game.press(name);
  game.run(ms, frameMs);
  game.lift(name);
}

function walk(game: Game, name: 'left' | 'right'): void {
  hold(game, name, LONG_WALK_MS, LONG_FRAME_MS);
}

function tapHand(game: Game, part: HandPart): void {
  const { width, height } = game.window();
  game.tap(handPlace(part, width, height));
}

// the pictures of one thing; the same picture of a door is at both ends of a wall
function thingPictures(game: Game, part: HandPart): readonly Shown[] {
  const isLeft = (shown: Shown): boolean => boxOf(shown).left < game.window().width / 2;
  const found = (PART_PICTURES[part] ?? []).flatMap((picture) => game.pictures(picture));
  switch (part) {
    case 'leftDoor':
      return found.filter(isLeft);
    case 'door':
      return found.filter((shown) => !isLeft(shown));
    default:
      return found;
  }
}

// on the hand of each door and near a corner, far from the hand
function tapDoors(game: Game): void {
  for (const part of ['leftDoor', 'door'] as const) {
    for (const shown of thingPictures(game, part)) {
      const { left, top, width, height } = boxOf(shown);
      game.tap({ x: left + 0.9 * width, y: top + 0.1 * height });
      tapHand(game, part);
    }
  }
}

function partsOf(game: Game): readonly HandPart[] {
  return game.room() === 'hall' ? HALL_PARTS : BEDROOM_PARTS;
}

// the moving arms and legs: the drawings in the frame of the character
function limbsOf(game: Game): readonly Shown[] {
  const [body] = game.person();
  return game.shown().filter(({ kind, x, y }) => kind === 'graphics' && body !== undefined && Math.hypot(x - body.x, y - body.y) <= TOLERANCE);
}

function iconsOf(game: Game): readonly Shown[] {
  const limbs = limbsOf(game);
  const { width, height } = game.window();
  const slots = inventoryLayout(width, height);
  return game.shown().filter((shown) => shown.kind === 'graphics' && !limbs.includes(shown) && !slots.some((box) => Math.hypot(shown.x - box.x - box.width / 2, shown.y - box.y - box.height / 2) <= TOLERANCE));
}

// the things whose hand shows; a hand or a drawing in any other place is named by its place
function handsOf(game: Game): readonly string[] {
  const { width, height } = game.window();
  const isAt = (shown: Shown, { x, y, radius }: ButtonPlace): boolean =>
    Math.hypot(shown.x - x, shown.y - y) <= TOLERANCE && Math.abs(shown.displayWidth - 2 * radius) <= TOLERANCE;
  const buttons = Object.values(buttonLayout(width, height));
  const circles = game.shown().filter((shown) => shown.kind === 'circle' && shown.interactive && !buttons.some((place) => isAt(shown, place)));
  const places = partsOf(game).map((part) => ({ part, place: handPlace(part, width, height) }));
  const icons = iconsOf(game);
  const drawings = icons
    .filter(({ x, y }) => !buttons.some((place) => Math.hypot(x - place.x, y - place.y) <= TOLERANCE))
    .filter(({ x, y }) => !circles.some((circle) => Math.hypot(x - circle.x, y - circle.y) <= circle.displayWidth / 2));
  const names = circles.map((circle) => {
    const part = places.find(({ place }) => isAt(circle, place))?.part;
    const hasDrawing = icons.some(({ x, y }) => Math.hypot(x - circle.x, y - circle.y) <= circle.displayWidth / 2);
    return `${part ?? `button at ${circle.x}, ${circle.y}`}${hasDrawing ? '' : ' with no hand'}`;
  });
  return [...names, ...drawings.map(({ x, y }) => `drawing at ${x}, ${y}`)].sort();
}

// the things whose hand the character is at; undefined while it is at the limit of one
function partsInReach(game: Game): readonly HandPart[] | undefined {
  const { width, height } = game.window();
  const { left, right } = personOf(game);
  const reach = HAND_REACH * scaleOf({ width, height });
  const hands = partsOf(game)
    .filter((part) => thingPictures(game, part).length > 0)
    .map((part) => ({ part, away: Math.abs((left + right) / 2 - handPlace(part, width, height).x) }));
  if (hands.some(({ away }) => Math.abs(away - reach) <= TOLERANCE)) {
    return undefined;
  }
  return hands
    .filter(({ away }) => away < reach)
    .map(({ part }) => part)
    .sort();
}

function expectHands(game: Game, parts: readonly HandPart[], label: string): void {
  const { width, height } = game.window();
  expect(handsOf(game), `${label} in ${width}x${height}: hands`).toEqual([...parts].sort());
}

// walks in short steps and checks the hands at each one
function walkAndExpectHands(game: Game, name: 'left' | 'right', steps: number, label: string): ReadonlySet<HandPart> {
  const reached = new Set<HandPart>();
  for (let step = 0; step < steps; step += 1) {
    hold(game, name, LONG_FRAME_MS, LONG_FRAME_MS);
    const parts = partsInReach(game);
    if (parts !== undefined) {
      expectHands(game, parts, `${label}, step ${step} to the ${name}`);
      for (const part of parts) {
        reached.add(part);
      }
    }
  }
  return reached;
}

// every hand whole in the window, on its thing, and apart from every other button
function expectHandPlaces(parts: readonly HandPart[], size: WindowSize, boxes: Readonly<Partial<Record<HandPart, ThingBox>>>): void {
  const { width, height } = size;
  const places = parts.map((part) => ({ name: part, ...handPlace(part, width, height) }));
  const buttons = Object.entries(buttonLayout(width, height)).map(([name, place]) => ({ name, ...place }));
  for (const { name, x, y, radius } of places) {
    const label = `${width}x${height}, hand of the ${name}`;
    expectNear(radius, HAND_RADIUS * Math.min(scaleOf(size), 1), `${label}: radius`);
    expect(x - radius, `${label}: left edge`).toBeGreaterThanOrEqual(0);
    expect(y - radius, `${label}: top edge`).toBeGreaterThanOrEqual(0);
    expect(x + radius, `${label}: right edge`).toBeLessThanOrEqual(width);
    expect(y + radius, `${label}: bottom edge`).toBeLessThanOrEqual(height);
    const box = boxes[name];
    expect(box !== undefined && x > box.x && x < box.x + box.width && y > box.y && y < box.y + box.height, `${label}: on its thing`).toBe(true);
    for (const other of [...places, ...buttons].filter((place) => place.name !== name)) {
      expect(Math.hypot(x - other.x, y - other.y), `${label}: clear of "${other.name}"`).toBeGreaterThanOrEqual(radius + other.radius);
    }
  }
}

function expectHandsInFront(game: Game, label: string): void {
  const kinds = game.shown().map(({ kind }) => kind);
  expect(kinds.indexOf('circle'), `${label}: the buttons in front of every picture`).toBeGreaterThan(kinds.lastIndexOf('image'));
}

const SETUP_KEY = 'character-setup';
const SHORT_MS = 300;
// the pet is stroked no longer than this
const STROKE_MS = 2_000;
const MOST_HEARTS = 3;

// of the 400x400 frame of a person
const HIP = 262 / 400;
// the left seat, as a share of the width and the height of the sofa picture
const LEFT_SEAT = { left: 0.09, right: 0.36, top: 0.6, bottom: 0.85 };

const PETS: readonly { readonly pet: Exclude<Pet, 'none'>; readonly picture: Picture }[] = [
  { pet: 'cat', picture: PET_CAT_SITTING },
  { pet: 'dog', picture: PET_DOG_SITTING },
  { pet: 'rabbit', picture: PET_RABBIT },
];

type Sitter = { readonly gender: Gender; readonly age: number; readonly pet: Pet };

const WOMAN: Sitter = { gender: 'girl', age: ADULT_AGE, pet: 'cat' };
const SITTERS: readonly Sitter[] = [
  { gender: 'girl', age: CHILD_AGE, pet: 'dog' },
  { gender: 'boy', age: CHILD_AGE, pet: 'none' },
  { gender: 'boy', age: ADULT_AGE, pet: 'rabbit' },
];

const POSES: Readonly<Record<Gender, readonly { readonly standing: Picture; readonly sitting: Picture }[]>> = {
  girl: [
    { standing: GIRL, sitting: GIRL_SITTING },
    { standing: GIRL_HOME_CLOTHES, sitting: GIRL_HOME_CLOTHES_SITTING },
  ],
  boy: [
    { standing: BOY, sitting: BOY_SITTING },
    { standing: BOY_HOME_CLOTHES, sitting: BOY_HOME_CLOTHES_SITTING },
  ],
};

function openHall(sitter: Sitter = WOMAN, size: WindowSize = IPAD_LANDSCAPE): Game {
  return openGame(player(sitter), size, { room: 'hall' });
}

// the character comes in at the left edge and walks between the hands of the pet and the sofa, where both show
function openAtSofa(sitter: Sitter = WOMAN, size: WindowSize = IPAD_LANDSCAPE): Game {
  const game = openHall(sitter, size);
  const middle = (handPlace('pet', size.width, size.height).x + handPlace('sofa', size.width, size.height).x) / 2;
  for (let step = 0; step < 2_000; step += 1) {
    const { left, right } = personOf(game);
    if ((left + right) / 2 >= middle) {
      break;
    }
    hold(game, 'right', FRAME_MS);
  }
  return game;
}

function petPictures({ pet }: Sitter): readonly Picture[] {
  return PETS.filter((candidate) => candidate.pet === pet).map(({ picture }) => picture);
}

function expectOnSofa(game: Game, sitter: Sitter, label: string): void {
  const { width, height } = game.window();
  const where = `${label} in ${width}x${height}`;
  const sofa = only(game, SOFA, `${where}: sofa`);
  const sofaBox = boxOf(sofa);
  for (const { standing, sitting } of POSES[sitter.gender]) {
    only(game, sitting, `${where}: ${sitting.key}`);
    expect(game.pictures(standing), `${where}: ${standing.key}`).toEqual([]);
  }

  expect(limbsOf(game), `${where}: arms and legs of a walk`).toEqual([]);

  const person = game.person();
  for (const shown of person) {
    expect(shown.angle, `${where}: the character is upright`).toBeCloseTo(0, 6);
    const hip = pointOf(shown, 0.5, HIP);
    expect((hip.x - sofaBox.left) / sofaBox.width, `${where}: right of the left end of the sofa`).toBeGreaterThan(LEFT_SEAT.left);
    expect((hip.x - sofaBox.left) / sofaBox.width, `${where}: on the left seat`).toBeLessThan(LEFT_SEAT.right);
    expect((hip.y - sofaBox.top) / sofaBox.height, `${where}: hips down on the seat`).toBeGreaterThan(LEFT_SEAT.top);
    expect((hip.y - sofaBox.top) / sofaBox.height, `${where}: hips above the floor`).toBeLessThan(LEFT_SEAT.bottom);
  }

  const order = game.shown();
  const depths = person.map((shown) => order.indexOf(shown));
  expect(Math.min(...depths), `${where}: the character in front of the sofa`).toBeGreaterThan(order.indexOf(sofa));
  for (const picture of petPictures(sitter)) {
    const pet = only(game, picture, `${where}: pet`);
    expect(order.indexOf(pet), `${where}: the pet in front of the character`).toBeGreaterThan(Math.max(...depths));
  }
  expectHandsInFront(game, where);
}

function expectPetAtRest(game: Game, picture: Picture, label: string): void {
  const { width, height } = game.window();
  const { x, y, ...size } = hallLayout(width, height).pet;
  expect(game.pictures(HEART), `${label}: hearts`).toEqual([]);
  expectInBox(only(game, picture, `${label}: pet`), { left: x, top: y, ...size }, `${label}: pet`);
}

function handDrawingOf(game: Game, part: HandPart): Shown | undefined {
  const { width, height } = game.window();
  const { x, y, radius } = handPlace(part, width, height);
  return iconsOf(game).find((shown) => Math.hypot(shown.x - x, shown.y - y) <= radius);
}

describe('the hands of the hall', () => {
  it('show on the sofa, the pet and the door in each step of a walk, only while the character is at them, for a child and a grown-up (AC3)', () => {
    for (const age of [CHILD_AGE, ADULT_AGE]) {
      const game = openHall({ ...WOMAN, age }, WIDE);

      const onTheLeft = walkAndExpectHands(game, 'left', 30, `age ${age}`);
      // enough for a child, which is slow, to walk to the other edge
      const onTheRight = walkAndExpectHands(game, 'right', 300, `age ${age}`);

      expect([...onTheLeft], `age ${age}: things on the way to the left`).toEqual(['leftDoor']);
      expect([...onTheRight].sort(), `age ${age}: things on the way to the right`).toEqual(['door', 'leftDoor', 'pet', 'sofa']);
    }
  });

  it('show on the sofa and not on a pet for a player with no pet (AC3)', () => {
    const game = openAtSofa({ ...WOMAN, pet: 'none' });

    expectHands(game, ['sofa'], 'at the sofa');
  });

  it('are whole, on their things and clear of each other and of the buttons in every window shape (AC4)', () => {
    for (const size of EVERY_WINDOW) {
      expectHandPlaces(HALL_PARTS, size, hallLayout(size.width, size.height));
    }
  });

  it('follow their things in each of several resizes, in front of every picture (AC4)', () => {
    const game = openAtSofa();

    for (const size of [IPAD_PORTRAIT, VERY_TALL, LANDSCAPE_DESKTOP, VERY_WIDE]) {
      game.resize(size);
      walk(game, 'left');
      expectHands(game, partsInReach(game) ?? [], 'at the left edge');
      expect(handsOf(game), 'the hand of the door at the left edge').toContain('leftDoor');
      walk(game, 'right');
      expectHands(game, partsInReach(game) ?? [], 'at the right edge');
      expect(handsOf(game), 'the hand of the door at the right edge').toContain('door');
      expectHandsInFront(game, `${size.width}x${size.height}`);
    }
  });
});

describe('the hand of the sofa', () => {
  it('makes the character sit on the sofa beside the pet, and then stand again where it stood (AC7)', () => {
    const game = openAtSofa();
    game.run(FRAME_MS);
    const standing = poseOf(game);
    const pictures = pictureOrder(game);

    tapHand(game, 'sofa');
    game.run(FRAME_MS);
    expectOnSofa(game, WOMAN, 'after the first tap');

    tapHand(game, 'sofa');
    game.run(FRAME_MS);
    expect(poseOf(game), 'the character after the second tap').toEqual(standing);
    expect(pictureOrder(game), 'the pictures of the room after the second tap').toEqual(pictures);
  });

  it('seats a girl, a boy and a man at the size they have, with each pet and with none (AC7)', () => {
    for (const sitter of SITTERS) {
      const label = `a ${sitter.gender} of ${sitter.age}`;
      const game = openAtSofa(sitter);
      game.run(FRAME_MS);
      const standing = game.person().map(({ displayWidth, displayHeight }) => [displayWidth, displayHeight]);

      tapHand(game, 'sofa');
      game.run(FRAME_MS);

      expectOnSofa(game, sitter, label);
      expect(
        game.person().map(({ displayWidth, displayHeight }) => [displayWidth, displayHeight]),
        `${label}: size on the sofa`,
      ).toEqual(standing);
    }
  });
});

describe('a character that sits on the sofa', () => {
  it('does not move on the arrows, opens no door and shows only the hand of the sofa, until it gets up (AC8)', () => {
    const game = openAtSofa(WOMAN, IPAD_PORTRAIT);
    expectHands(game, ['sofa', 'pet'], 'before the first tap');
    expect(limbsOf(game).length, 'arms and legs in the last step of the walk').toBeGreaterThan(0);
    tapHand(game, 'sofa');
    expectOnSofa(game, WOMAN, 'right after the first tap');
    game.run(FRAME_MS);
    expectOnSofa(game, WOMAN, 'after the first tap');
    const sitting = poseOf(game);
    const stoodBefore = openAtSofa(WOMAN, IPAD_PORTRAIT);
    stoodBefore.run(FRAME_MS);
    tapHand(stoodBefore, 'sofa');
    expect(sitting, 'the character after a walk, against one that stood').toEqual(poseOf(stoodBefore));

    expectHands(game, ['sofa'], 'on the sofa');
    for (const name of ['left', 'right', 'up'] as const) {
      hold(game, name, SHORT_MS);
      expect(poseOf(game), `the character after "${name}"`).toEqual(sitting);
    }
    tapDoors(game);
    game.run(2 * DOOR_TIME_MS);
    expect(game.restarts, 'rooms opened from the sofa').toEqual([]);
    expect(game.pictures(DOOR), 'closed doors').toHaveLength(2);

    tapHand(game, 'sofa');
    game.run(FRAME_MS);
    expectHands(game, ['sofa', 'pet'], 'after it gets up');
    const standing = personOf(game);
    hold(game, 'left', SHORT_MS);
    expect(personOf(game).left, 'a walk after it gets up').toBeLessThan(standing.left - 1);
  });

  it('stays on the sofa in each of several resizes, and opens the setup screen on the settings button (AC8)', () => {
    const game = openAtSofa();
    tapHand(game, 'sofa');

    for (const size of [IPAD_PORTRAIT, VERY_WIDE, VERY_TALL, FOUR_TO_THREE]) {
      game.resize(size);
      expectOnSofa(game, WOMAN, 'after a resize');
      game.run(FRAME_MS);
      expectOnSofa(game, WOMAN, 'a frame after a resize');
      expectHands(game, ['sofa'], 'after a resize');
    }
    game.tap(buttonLayout(FOUR_TO_THREE.width, FOUR_TO_THREE.height).settings);

    expect(game.opened, 'screens').toEqual([SETUP_KEY]);
  });
});

describe('the hand of the pet', () => {
  it('strokes the pet: the hand moves, the pet snuggles down on the seat, and hearts rise in front of the character (AC9)', () => {
    const game = openAtSofa();
    const pet = only(game, PET_CAT_SITTING, 'pet');
    const { top, height } = boxOf(pet);
    const petHeights: number[] = [];
    const handPlaces = new Set<number | undefined>();
    const heartTops = new Map<Shown, number[]>();

    tapHand(game, 'pet');
    for (let passed = 0; passed < STROKE_MS; passed += LONG_FRAME_MS) {
      game.run(LONG_FRAME_MS, LONG_FRAME_MS);
      const order = game.shown();
      for (const heart of game.pictures(HEART)) {
        heartTops.set(heart, [...(heartTops.get(heart) ?? []), boxOf(heart).top]);
        expect(order.indexOf(heart), 'a heart in front of the character').toBeGreaterThan(Math.max(...game.person().map((shown) => order.indexOf(shown))));
      }
      const box = boxOf(only(game, PET_CAT_SITTING, 'pet while it is stroked'));
      expectNear(box.top + box.height, top + height, 'the pet stays on the seat');
      petHeights.push(box.height);
      handPlaces.add(handDrawingOf(game, 'pet')?.x);
    }

    expect(heartTops.size, 'hearts').toBeGreaterThan(0);
    for (const tops of heartTops.values()) {
      expect(tops.at(-1), 'a heart higher than where it started').toBeLessThan(tops[0] ?? Number.NaN);
    }
    expect(Math.min(...petHeights), 'lowest height of the pet').toBeLessThan(0.98 * height);
    expect(handPlaces.size, 'places of the moving hand').toBeGreaterThan(2);
    expectPetAtRest(game, PET_CAT_SITTING, 'after the stroke');
    expectHands(game, ['pet', 'sofa'], 'after the stroke');
  });

  it('strokes each kind of pet again after the first time, also through a resize (AC9)', () => {
    for (const { pet, picture } of PETS) {
      const game = openAtSofa({ ...WOMAN, pet });

      for (const stroke of ['first', 'second']) {
        tapHand(game, 'pet');
        game.run(SHORT_MS);
        expect(game.pictures(HEART).length, `${pet}, ${stroke} stroke: hearts`).toBeGreaterThan(0);
        game.run(STROKE_MS - SHORT_MS);
        expectPetAtRest(game, picture, `${pet}, after the ${stroke} stroke`);
      }

      tapHand(game, 'pet');
      game.run(SHORT_MS);
      game.resize(IPAD_PORTRAIT);
      game.run(STROKE_MS - SHORT_MS);
      expectPetAtRest(game, picture, `${pet}, after a stroke through a resize`);
    }
  });

  it('changes nothing on more taps while the pet is stroked (AC9)', () => {
    const game = openAtSofa();
    let mostHearts = 0;

    for (let passed = 0; passed < 1_000; passed += 100) {
      tapHand(game, 'pet');
      tapHand(game, 'pet');
      game.run(100, 10);
      mostHearts = Math.max(mostHearts, game.pictures(HEART).length);
    }
    game.run(STROKE_MS - 1_000);

    expect(mostHearts, 'hearts at one time').toBeGreaterThan(0);
    expect(mostHearts, 'hearts at one time').toBeLessThanOrEqual(MOST_HEARTS);
    expectPetAtRest(game, PET_CAT_SITTING, 'two seconds after the first tap');
  });
});

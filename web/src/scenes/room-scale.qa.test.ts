import { describe, expect, it, vi } from 'vitest';

import {
  CITY_WALLPAPER,
  CLUB_FLOOR,
  CLUB_WALLPAPER,
  CORRIDOR_WALLPAPER,
  EMBLEM,
  GIRL,
  GIRL_MOVING_FRONT,
  GIRL_MOVING_SIDE,
  GIRL_SITTING,
  KITCHEN_FLOOR,
  KITCHEN_FURNITURE,
  LIFT_FLOOR,
  LIFT_WALLPAPER,
  MCDONALDS_FLOOR,
  MCDONALDS_WALLPAPER,
  METRO_ENTRANCE,
  METRO_FLOOR,
  METRO_WALLPAPER,
  STREET_FLOOR,
  STREET_WALLPAPER,
  TOILET_FLOOR,
  TOILET_FURNITURE,
  TOILET_WALLPAPER,
  TRAIN_BENCHES,
  TRAIN_DOORS,
  TRAIN_FLOOR,
  TRAIN_WALLPAPER,
} from '../assets';
import type { Character } from '../character';
import { approachRendered, portalBox, portalCenter, portalHand, sceneAsset, expectStreetBackdrop } from '../qa/club-entrance/fake-game';
import { GAME_CLOCK_KEY, GameClock } from '../game-clock';
import { isSchoolGoal } from '../qa/school98/legacy-goal';
import { TEXTS } from '../texts';
import { clockPlace, clockStripHeight } from './clock-place';
import { metroSignPlace } from './metro-rooms';
import { type ButtonName, buttonLayout, handPlace, TrainingScene } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const CHARACTER_KEY = 'character';
const ROOM_WIDTH = 800;
const ROOM_HEIGHT = 600;
const WALL_HEIGHT = 420;
const FLOOR_HEIGHT = 180;
// the furniture of a 4:3 window ends this far below the top of the floor
const BELOW_WALL = 130;
const TOLERANCE = 0.5;
// two pieces of a wall or a floor may lie over each other by this many pixels, so that no line shows between them
const SEAM = 2;
const FRAME_MS = 10;
const FINGER = { id: 1, pointerId: 11 };

// in the 680 units wide picture of the benches, which stands in the middle of the room: the left edge of each seat
const SEAT_LEFTS = { seat1: 0, seat2: 125, seat3: 430, seat4: 555 };
const SEAT_WIDTH = 125;
const BENCHES_LEFT = 60;
const BENCHES_WIDTH = 680;
// in the picture of the club wall: the rail on top of the blue pads
const PADS_TOP = 264;
// around the button, in the 800x600 room
const BUTTON_BORDER = 2;
const SIGN_FONT_SIZE = 22;
const CEILING_COLOR = 0xefe8d6;
const TUNNEL_LIGHT_COLOR = 0xf2c063;

type RoomData = NonNullable<Parameters<TrainingScene['create']>[0]>;
type RoomName = NonNullable<RoomData['room']>;
type HandName = Parameters<typeof handPlace>[0];
type WindowSize = { readonly width: number; readonly height: number };
type Point = { readonly x: number; readonly y: number };
type Box = { readonly left: number; readonly top: number; readonly width: number; readonly height: number };
type Picture = { readonly key: string; readonly url: string };
type Texture = { readonly url: string; readonly width: number; readonly height: number };
type Handler = (...args: unknown[]) => void;
type Listener = { readonly event: string; readonly handler: Handler; readonly context: unknown };
type Fill = { readonly color: number; readonly box: Box };
type Shown = {
  readonly kind: 'image' | 'circle' | 'rectangle' | 'triangle' | 'graphics' | 'text';
  key: string;
  text: string;
  fontSize: number;
  x: number;
  y: number;
  originX: number;
  originY: number;
  displayWidth: number;
  displayHeight: number;
  flipX: boolean;
  depth: number;
  visible: boolean;
  alpha: number;
  interactive: boolean;
  color: number;
  // the rectangles that a graphics object draws, from its own place
  fills: Fill[];
  readonly listeners: Listener[];
};

type Game = {
  // what the player sees, back to front
  readonly shown: () => readonly Shown[];
  readonly pictures: (picture: Picture) => readonly Shown[];
  readonly window: () => WindowSize;
  readonly run: (ms: number) => void;
  readonly tap: (place: Point) => void;
  readonly hold: (name: ButtonName, ms: number, afterFrame?: () => void) => void;
  readonly resize: (size: WindowSize) => void;
};

const NO_SIZE: WindowSize = { width: 0, height: 0 };
const FOUR_TO_THREE: WindowSize = { width: 800, height: 600 };
const IPAD_LANDSCAPE: WindowSize = { width: 1180, height: 820 };
const IPAD_PORTRAIT: WindowSize = { width: 820, height: 1180 };
const PHONE_LANDSCAPE: WindowSize = { width: 844, height: 390 };
const PHONE_PORTRAIT: WindowSize = { width: 390, height: 844 };
// the window of the owner
const BIG: WindowSize = { width: 1916, height: 880 };
const FULL_HD: WindowSize = { width: 1920, height: 1080 };
const BIGGEST: WindowSize = { width: 3440, height: 1440 };
const VERY_WIDE: WindowSize = { width: 3840, height: 480 };
const VERY_TALL: WindowSize = { width: 320, height: 2160 };
const WIDE_WINDOWS: readonly WindowSize[] = [FOUR_TO_THREE, IPAD_LANDSCAPE, PHONE_LANDSCAPE, FULL_HD, BIGGEST, VERY_WIDE];
const TALL_WINDOWS: readonly WindowSize[] = [PHONE_PORTRAIT, VERY_TALL, { width: 768, height: 1024 }];

const PLAYER: Character = { gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 3, kimono: 'white', pet: 'none' };

const TRAINS: readonly RoomData[] = [
  { room: 'firstTrain', from: 'varketili' },
  { room: 'secondTrain', from: 'stationSquare2' },
];

type Place = { readonly start: RoomData; readonly wallpaper: Picture; readonly floor: Picture };

const PLACES: readonly Place[] = (
  [
    ['firstTrain', TRAIN_WALLPAPER, TRAIN_FLOOR],
    ['secondTrain', TRAIN_WALLPAPER, TRAIN_FLOOR],
    ['varketili', METRO_WALLPAPER, METRO_FLOOR],
    ['stationSquare', METRO_WALLPAPER, METRO_FLOOR],
    ['stationSquare2', METRO_WALLPAPER, METRO_FLOOR],
    ['technicalUniversity', METRO_WALLPAPER, METRO_FLOOR],
    ['passage', METRO_WALLPAPER, METRO_FLOOR],
    ['street', STREET_WALLPAPER, STREET_FLOOR],
    ['universityStreet', CITY_WALLPAPER, STREET_FLOOR],
    ['clubStreet', CITY_WALLPAPER, STREET_FLOOR],
    ['corridor', CORRIDOR_WALLPAPER, KITCHEN_FLOOR],
    ['lift', LIFT_WALLPAPER, LIFT_FLOOR],
    ['ground', CORRIDOR_WALLPAPER, KITCHEN_FLOOR],
    ['toilet', TOILET_WALLPAPER, TOILET_FLOOR],
    ['mcdonalds', MCDONALDS_WALLPAPER, MCDONALDS_FLOOR],
    ['club', CLUB_WALLPAPER, CLUB_FLOOR],
  ] satisfies readonly (readonly [RoomName, Picture, Picture])[]
).map(([room, wallpaper, floor]) => ({ start: { room }, wallpaper, floor }));

const IMAGE_SVG_URLS: Record<string, string> = import.meta.glob('../assets/images/*.svg', { query: '?url', import: 'default', eager: true });
const IMAGE_SVG_TEXTS: Record<string, string> = import.meta.glob('../assets/images/*.svg', { query: '?raw', import: 'default', eager: true });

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

// as in Phaser, a scale multiplies the own size of an object, and a new texture keeps the scale
function gameObject(shown: Shown, textures: ReadonlyMap<string, Texture>): object {
  const { displayWidth: ownWidth, displayHeight: ownHeight } = shown;
  const set = (changes: Partial<Shown>): object => Object.assign(shown, changes) && self;
  Object.defineProperty(shown, 'width', { get: () => shown.displayWidth });
  Object.defineProperty(shown, 'height', { get: () => shown.displayHeight });
  const self: object = withFallback(
    Object.assign(shown, {
      setOrigin: (originX = 0.5, originY = originX) => set({ originX, originY }),
      setPosition: (x = 0, y = x) => set({ x, y }),
      setX: (x: number) => set({ x }),
      setY: (y: number) => set({ y }),
      setSize: (displayWidth: number, displayHeight: number) => set({ displayWidth, displayHeight }),
      setDisplaySize: (displayWidth: number, displayHeight: number) => set({ displayWidth, displayHeight }),
      setScale: (x: number, y = x) => set({ displayWidth: x * ownWidth, displayHeight: y * ownHeight }),
      setFlipX: (flipX: boolean) => set({ flipX }),
      setDepth: (depth: number) => set({ depth }),
      setVisible: (visible: boolean) => set({ visible }),
      setAlpha: (alpha: number) => set({ alpha }),
      setInteractive: () => set({ interactive: true }),
      disableInteractive: () => set({ interactive: false }),
      setText: (text: string | number) => set(wordsSize(String(text), shown.fontSize)),
      setFontSize: (size: string | number) => set(wordsSize(shown.text, Number.parseFloat(String(size)))),
      setTexture: (key: string) => {
        const { width = 1, height = 1 } = textures.get(shown.key) ?? {};
        const next = textures.get(key) ?? { width: 1, height: 1 };
        return set({ key, displayWidth: (shown.displayWidth * next.width) / width, displayHeight: (shown.displayHeight * next.height) / height });
      },
      clear: () => set({ fills: [] }),
      fillStyle: (color: number) => set({ color }),
      setFillStyle: (color: number) => set({ color }),
      fillRect: (left: number, top: number, width: number, height: number) =>
        set({ fills: [...shown.fills, { color: shown.color, box: { left, top, width, height } }] }),
      destroy: () => set({ visible: false }),
      on: (event: string, handler: Handler, context?: unknown) => shown.listeners.push({ event, handler, context }) && self,
    }),
  );
  return self;
}

// one room of the training screen, as Phaser runs it
function openGame(data: RoomData, size: WindowSize): Game {
  const scene = new TrainingScene();
  const textures = new Map<string, Texture>();
  const objects: Shown[] = [];
  const resizeListeners: Handler[] = [];
  const clock = new GameClock();
  let passedMs = 0;

  const draw = (kind: Shown['kind'], own: Partial<Shown>): object => {
    const origin = kind === 'text' || kind === 'graphics' ? 0 : 0.5;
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
      flipX: false,
      depth: 0,
      visible: true,
      alpha: 1,
      interactive: false,
      color: 0,
      fills: [],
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
  });
  const registry = new Map<string, unknown>([
    [CHARACTER_KEY, PLAYER],
    [GAME_CLOCK_KEY, clock],
  ]);
  Object.assign(scene, {
    scale,
    events: withFallback({}),
    add: withFallback({
      image: (x: number, y: number, key: string) => {
        const { width = 0, height = 0 } = textures.get(key) ?? {};
        return draw('image', { x, y, key, displayWidth: width, displayHeight: height });
      },
      circle: (x = 0, y = 0, radius = 128) => draw('circle', { x, y, displayWidth: 2 * radius, displayHeight: 2 * radius }),
      rectangle: (x = 0, y = 0, width = 128, height = 128, color = 0) =>
        draw('rectangle', { x, y, displayWidth: width, displayHeight: height, color }),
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
    scene: withFallback({}),
    sound: withFallback({}),
    cache: { audio: { exists: () => false } },
    registry: { get: (key: string) => registry.get(key), has: (key: string) => registry.has(key) },
  });
  scene.preload();
  scene.create(data);

  const visible = (): readonly Shown[] => objects.filter((shown) => shown.visible && shown.alpha > 0).sort((a, b) => a.depth - b.depth);
  const run = (ms: number, afterFrame?: () => void): void => {
    for (let passed = 0; passed < ms; passed += FRAME_MS) {
      clock.run(FRAME_MS);
      passedMs += FRAME_MS;
      scene.update(passedMs, FRAME_MS);
      afterFrame?.();
    }
  };
  const touched = ({ x, y }: Point): Shown | undefined =>
    visible()
      .filter((shown) => shown.interactive && shown.kind === 'circle' && Math.hypot(x - shown.x, y - shown.y) <= shown.displayWidth / 2)
      .at(-1);
  const fire = (target: Shown | undefined, events: readonly string[]): void => {
    for (const { handler, context } of target?.listeners.filter(({ event }) => events.includes(event)) ?? []) {
      handler.call(context, FINGER, 0, 0, { stopPropagation: () => undefined });
    }
  };
  return {
    shown: visible,
    pictures: ({ url }) => visible().filter(({ kind, key }) => kind === 'image' && url !== '' && textures.get(key)?.url === url),
    window: () => ({ width: scale.width, height: scale.height }),
    run,
    tap: (place) => {
      const target = touched(place);
      fire(target, ['pointerdown']);
      fire(target, ['pointerup', 'pointerout']);
    },
    hold: (name, ms, afterFrame) => {
      const button = touched(buttonLayout(scale.width, scale.height)[name]);
      expect(button, `a button "${name}" to tap`).toBeDefined();
      fire(button, ['pointerdown']);
      run(ms, afterFrame);
      fire(button, ['pointerup', 'pointerout']);
    },
    resize: (next) => {
      Object.assign(scale, next);
      for (const handler of resizeListeners) {
        handler({ ...next });
      }
    },
  };
}

function boxOf({ x, y, originX, originY, displayWidth, displayHeight }: Shown): Box {
  return { left: x - originX * displayWidth, top: y - originY * displayHeight, width: displayWidth, height: displayHeight };
}

function scaleOf({ width, height }: WindowSize): number {
  return Math.min(width / ROOM_WIDTH, height / ROOM_HEIGHT);
}

function floorLineOf({ height }: WindowSize): number {
  return (height * WALL_HEIGHT) / ROOM_HEIGHT;
}

function nameOf({ room }: RoomData, { width, height }: WindowSize): string {
  return `${room} in ${width}x${height}`;
}

function expectNear(actual: number, expected: number, label: string, tolerance = TOLERANCE): void {
  expect(Math.abs(actual - expected), `${label}: ${actual} against ${expected}`).toBeLessThanOrEqual(tolerance);
}

function only(game: Game, picture: Picture, label: string): Box {
  const found = game.pictures(picture);
  expect(found, `${label}: one picture ${picture.key}`).toHaveLength(1);
  const [shown] = found;
  return shown === undefined ? expect.fail(`${label}: no picture ${picture.key}`) : boxOf(shown);
}

// left to right
function piecesOf(game: Game, picture: Picture): readonly Shown[] {
  return [...game.pictures(picture)].sort((a, b) => boxOf(a).left - boxOf(b).left);
}

// the piece of the wall in the middle of the window
function middlePiece(game: Game, picture: Picture, label: string, worldAnchored = false): Box {
  const pieces = piecesOf(game, picture).map(boxOf);
  const { width } = game.window();
  return (
    pieces.find((piece) => worldAnchored
      ? piece.left <= width / 2 && piece.left + piece.width >= width / 2
      : Math.abs(piece.left + piece.width / 2 - width / 2) <= SEAM) ??
    expect.fail(`${label}: no piece of ${picture.key} in the middle, only ${pieces.map(({ left, width: own }) => `${left}+${own}`).join(', ')}`)
  );
}

// every piece has this scale, one end to the other end of the window, without a gap and each the mirror of the one before
function expectPieces(game: Game, picture: Picture, size: WindowSize, { scale, top }: { readonly scale: number; readonly top: number }, label: string): void {
  const pieces = piecesOf(game, picture);
  const where = `${label}: ${picture.key}`;
  expect(pieces.length, `${where}: pieces`).toBeGreaterThan(0);
  pieces.forEach((piece, index) => {
    const box = boxOf(piece);
    expectNear(box.width, scale * size.width, `${where}: width of a piece`, SEAM);
    expectNear(box.height, scale * size.height, `${where}: height of a piece`, SEAM);
    expectNear(box.top, top, `${where}: top of a piece`, SEAM);
    const before = pieces[index - 1];
    if (before !== undefined) {
      const end = boxOf(before).left + boxOf(before).width;
      expect(box.left, `${where}: no gap between two pieces`).toBeLessThanOrEqual(end + 1e-6);
      expect(box.left, `${where}: two pieces side by side`).toBeGreaterThanOrEqual(end - SEAM);
      expect(piece.flipX, `${where}: a mirror of the piece before`).toBe(!before.flipX);
    }
  });
  const { width } = game.window();
  const boxes = pieces.map(boxOf);
  expect(Math.min(...boxes.map(({ left }) => left)), `${where}: from the left edge`).toBeLessThanOrEqual(TOLERANCE);
  expect(Math.max(...boxes.map((box) => box.left + box.width)), `${where}: to the right edge`).toBeGreaterThanOrEqual(width - TOLERANCE);
}

// in a window as wide as 4:3 or wider
function expectOneScale(game: Game, { start, wallpaper, floor }: Place): void {
  const size = game.window();
  const label = nameOf(start, size);
  const scale = scaleOf(size);
  const floorLine = floorLineOf(size);
  const background = sceneAsset(start.room, 'wallpaper', wallpaper);
  expectStreetBackdrop({ room: start.room, size, pictures: game.pictures });
  if (background.key === 'tbilisi-sky') {
    const sky = only(game, background, label);
    expectNear(sky.left, 0, `${label}: sky starts at left`);
    expectNear(sky.top, 0, `${label}: sky starts at top`);
    expectNear(sky.width, size.width, `${label}: sky fills width`);
    expectNear(sky.height, floorLine, `${label}: sky reaches pavement`);
  } else expectPieces(game, background, { width: ROOM_WIDTH, height: WALL_HEIGHT }, { scale, top: 0 }, label);
  expectPieces(game, floor, { width: ROOM_WIDTH, height: FLOOR_HEIGHT }, { scale, top: floorLine }, label);
  for (const { top, height } of piecesOf(game, background).map(boxOf)) {
    for (const ground of piecesOf(game, floor).map(boxOf)) {
      expect(ground.top, `${label}: no gap between the wall and the floor`).toBeLessThanOrEqual(top + height + 1e-6);
      expect(ground.top + ground.height, `${label}: the floor down to the bottom`).toBeGreaterThanOrEqual(size.height - TOLERANCE);
    }
  }
  middlePiece(game, background, label, start.room === 'club');
}

function svgText({ key, url }: Picture): string {
  const path = Object.keys(IMAGE_SVG_URLS).find((p) => IMAGE_SVG_URLS[p] === url);
  expect(path, `${key}: one of the game's own SVG pictures`).toBeDefined();
  return path === undefined ? '' : (IMAGE_SVG_TEXTS[path] ?? '');
}

function numberIn(tag: string, name: string): number {
  return Number(new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? 0);
}

// the bounds of each closed part of a path
function pathBoxes(d: string): readonly Box[] {
  return d
    .split(/(?=[Mm])/)
    .filter((part) => part.trim() !== '')
    .map((part) => {
      let x = 0;
      let y = 0;
      const xs: number[] = [];
      const ys: number[] = [];
      for (const [, command = '', rest = ''] of part.matchAll(/([a-zA-Z])([^a-zA-Z]*)/g)) {
        const numbers = (rest.match(/-?\d*\.?\d+/g) ?? []).map(Number);
        const isRelative = command === command.toLowerCase();
        const letter = command.toUpperCase();
        const [first = 0] = numbers;
        const [lastX = 0, lastY = 0] = numbers.slice(-2);
        if (letter === 'H') {
          x = isRelative ? x + first : first;
        } else if (letter === 'V') {
          y = isRelative ? y + first : first;
        } else if (letter !== 'Z') {
          x = isRelative ? x + lastX : lastX;
          y = isRelative ? y + lastY : lastY;
        }
        xs.push(x);
        ys.push(y);
      }
      return { left: Math.min(...xs), top: Math.min(...ys), width: Math.max(...xs) - Math.min(...xs), height: Math.max(...ys) - Math.min(...ys) };
    });
}

type WallThings = { readonly windows: readonly Box[]; readonly poles: readonly Box[] };

// in the picture of the wall of a train: the holes and their frames, and the yellow poles
function trainWallThings(): WallThings {
  const svg = svgText(TRAIN_WALLPAPER);
  const rects = [...svg.matchAll(/<rect\b[^>]*>/g)].map(([tag]) => {
    const line = /\sstroke="/.test(tag) ? numberIn(tag, 'stroke-width') : 0;
    const box: Box = {
      left: numberIn(tag, 'x') - line / 2,
      top: numberIn(tag, 'y') - line / 2,
      width: numberIn(tag, 'width') + line,
      height: numberIn(tag, 'height') + line,
    };
    return { box, isFrame: line > 0 };
  });
  const holes = [...svg.matchAll(/<path\b[^>]*\sd="([^"]*)"/g)].flatMap(([, d = '']) => pathBoxes(d)).filter(({ width }) => width < ROOM_WIDTH);
  return {
    windows: [...holes, ...rects.filter(({ isFrame }) => isFrame).map(({ box }) => box)],
    poles: rects.filter(({ box, isFrame }) => !isFrame && box.width <= 20 && box.height >= 100).map(({ box }) => box),
  };
}

// a thing of the picture, where the player sees it
function onScreen({ left, top, width, height }: Box, wall: Shown): Box {
  const { left: wallLeft, top: wallTop, width: wallWidth, height: wallHeight } = boxOf(wall);
  const across = wallWidth / ROOM_WIDTH;
  const down = wallHeight / WALL_HEIGHT;
  const from = wall.flipX ? ROOM_WIDTH - left - width : left;
  return { left: wallLeft + across * from, top: wallTop + down * top, width: across * width, height: down * height };
}

function overlap(a: Box, b: Box): boolean {
  return (
    Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left) > TOLERANCE &&
    Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top) > TOLERANCE
  );
}

function expectDoorOnPlainWall(game: Game, start: RoomData): void {
  const label = nameOf(start, game.window());
  const door = only(game, TRAIN_DOORS, label);
  const { windows, poles } = trainWallThings();
  const pieces = game.pictures(TRAIN_WALLPAPER);
  expect(pieces.length, `${label}: pieces of the wall`).toBeGreaterThan(0);
  for (const wall of pieces) {
    expect(
      windows.map((box) => onScreen(box, wall)).filter((box) => overlap(box, door)),
      `${label}: windows under the door`,
    ).toEqual([]);
    expect(
      poles.map((box) => onScreen(box, wall)).filter((box) => overlap(box, door)),
      `${label}: poles under the door`,
    ).toEqual([]);
  }
  // the wall keeps the two windows on each side of the door
  expect(windows.length, 'windows and their frames in the wall').toBeGreaterThanOrEqual(4);
  expect(poles.length, 'poles at the wall').toBeGreaterThan(0);
}

function isHandShown(game: Game, part: HandName): boolean {
  const { width, height } = game.window();
  const { x, y } = handPlace(part, width, height);
  return game.shown().some((shown) => shown.kind === 'circle' && shown.interactive && Math.hypot(shown.x - x, shown.y - y) <= TOLERANCE);
}

function standingAt(game: Game): number {
  const [body] = [GIRL, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE].flatMap((picture) => game.pictures(picture));
  return body === undefined ? expect.fail('no standing or walking character') : boxOf(body).left + boxOf(body).width / 2;
}

// until the character is in front of this place, or at the edge of the window
function walkTo(game: Game, x: number): void {
  for (let step = 0; step < 300; step += 1) {
    const before = standingAt(game);
    if (Math.abs(x - before) < 20 * scaleOf(game.window())) {
      break;
    }
    game.hold(x < before ? 'left' : 'right', 50);
    if (standingAt(game) === before) {
      break;
    }
  }
  game.run(FRAME_MS);
}

function sitOnFreeSeat(game: Game, seats: ReadonlyMap<HandName, Box>, label: string): void {
  const { width, height } = game.window();
  for (const [seat, { left, width: seatWidth }] of seats) {
    walkTo(game, left + seatWidth / 2);
    if (isHandShown(game, seat)) {
      game.tap(handPlace(seat, width, height));
      game.run(FRAME_MS);
      expect(game.pictures(GIRL_SITTING), `${label}: the sitting character`).toHaveLength(1);
      return;
    }
  }
  expect.fail(`${label}: no seat takes the character`);
}

// each seat whole, beside the door, at the piece of the wall where it stands in the 800x600 room
function expectSeats(start: RoomData, size: WindowSize): void {
  const game = openGame(start, size);
  const label = nameOf(start, size);
  const benches = only(game, TRAIN_BENCHES, label);
  const door = only(game, TRAIN_DOORS, label);
  const wall = middlePiece(game, TRAIN_WALLPAPER, label);
  expect(benches.top, `${label}: the seats under the clock`).toBeGreaterThanOrEqual(clockStripHeight(size.width, size.height) - TOLERANCE);
  expect(benches.top + benches.height, `${label}: the seats over the bottom`).toBeLessThanOrEqual(size.height + TOLERANCE);

  const unit = benches.width / BENCHES_WIDTH;
  const seats = new Map<HandName, Box>();
  for (const [seat, seatLeft] of Object.entries(SEAT_LEFTS) as [keyof typeof SEAT_LEFTS, number][]) {
    const box: Box = { left: benches.left + unit * seatLeft, top: benches.top, width: unit * SEAT_WIDTH, height: benches.height };
    const right = box.left + box.width;
    expect(box.left, `${label}: ${seat} in the window`).toBeGreaterThanOrEqual(-TOLERANCE);
    expect(right, `${label}: ${seat} in the window`).toBeLessThanOrEqual(size.width + TOLERANCE);
    const isBeside = seatLeft < BENCHES_WIDTH / 2 ? right <= door.left + TOLERANCE : box.left >= door.left + door.width - TOLERANCE;
    expect(isBeside, `${label}: ${seat} beside the door`).toBe(true);
    const onWall = ((box.left - wall.left) * ROOM_WIDTH) / wall.width;
    expectNear(onWall, BENCHES_LEFT + seatLeft, `${label}: ${seat} at its place of the wall`, 2);
    seats.set(seat, box);
  }
  sitOnFreeSeat(game, seats, label);
}

// the filled rectangles, back to front
function fillsOf(game: Game): readonly (Fill & { readonly depth: number })[] {
  return game.shown().flatMap((shown) => {
    const { x, y, depth, color } = shown;
    if (shown.kind === 'rectangle') {
      return [{ color, box: boxOf(shown), depth }];
    }
    return shown.fills.map((fill) => ({ ...fill, box: { ...fill.box, left: x + fill.box.left, top: y + fill.box.top }, depth }));
  });
}

function isIn({ x, y }: Point, { left, top, width, height }: Box): boolean {
  return x >= left && x <= left + width && y >= top && y <= top + height;
}

// what the player sees at this place, of the wall and the fills behind it
function seenAt(game: Game, place: Point): string {
  const wall = game.pictures(TRAIN_WALLPAPER).map((shown) => ({ name: 'wall', box: boxOf(shown), depth: shown.depth }));
  const fills = fillsOf(game).map(({ color, box, depth }) => ({ name: `#${color.toString(16)}`, box, depth }));
  return (
    [...wall, ...fills]
      .filter(({ box }) => isIn(place, box))
      .sort((a, b) => a.depth - b.depth)
      .at(-1)?.name ?? 'nothing'
  );
}

function expectTallTrain(game: Game, start: RoomData): void {
  const size = game.window();
  const label = nameOf(start, size);
  const scale = scaleOf(size);
  const wallTop = floorLineOf(size) - scale * WALL_HEIGHT;
  expectPieces(game, TRAIN_WALLPAPER, { width: ROOM_WIDTH, height: WALL_HEIGHT }, { scale, top: wallTop }, label);
  middlePiece(game, TRAIN_WALLPAPER, label);

  const ceiling = `#${CEILING_COLOR.toString(16)}`;
  for (const x of [1, size.width / 2, size.width - 1]) {
    for (const y of [1, wallTop / 2, wallTop - SEAM - 1]) {
      expect(seenAt(game, { x, y }), `${label}: above the wall at ${x}, ${y}`).toBe(ceiling);
    }
  }

  const walls = game.pictures(TRAIN_WALLPAPER);
  const holes = walls
    .flatMap((wall) => trainWallThings().windows.map((box) => onScreen(box, wall)))
    .filter(({ left, width }) => left >= 0 && left + width <= size.width);
  expect(holes.length, `${label}: windows`).toBeGreaterThan(0);
  const windowsTop = Math.min(...holes.map(({ top }) => top));
  const windowsBottom = Math.max(...holes.map(({ top, height }) => top + height));
  for (let moment = 0; moment < 4; moment += 1) {
    const lights = fillsOf(game).filter(({ color, box }) => color === TUNNEL_LIGHT_COLOR && box.left < size.width && box.left + box.width > 0);
    expect(lights.length, `${label}: tunnel lights`).toBeGreaterThan(0);
    for (const { box, depth } of lights) {
      expect(box.top, `${label}: a light under the top of the windows`).toBeGreaterThan(windowsTop);
      expect(box.top + box.height, `${label}: a light over the bottom of the windows`).toBeLessThan(windowsBottom);
      expect(depth, `${label}: a light behind the wall`).toBeLessThan(Math.min(...walls.map((wall) => wall.depth)));
    }
    for (const { left, top, width, height } of holes) {
      const place = { x: left + width / 2, y: top + height / 2 };
      const behind = fillsOf(game)
        .filter(({ box }) => isIn(place, box))
        .at(-1);
      expect(behind?.color, `${label}: the dark or a light behind a window`).toBeDefined();
      expect(behind?.color, `${label}: the dark or a light behind a window`).not.toBe(CEILING_COLOR);
    }
    game.run(100);
  }
}

// the furniture stands as far below the wall as in a 4:3 window
function expectFurnitureAtWall(game: Game, picture: Picture, room: RoomData): void {
  const size = game.window();
  const label = nameOf(room, size);
  const { top, height } = only(game, picture, label);
  expectNear(top + height, floorLineOf(size) + scaleOf(size) * BELOW_WALL, `${label}: bottom of the furniture`);
  expect(top, `${label}: top of the furniture under the clock`).toBeGreaterThan(clockStripHeight(size.width, size.height));
  if (room.room === 'kitchen') {
    const { x, y } = handPlace('wallCabinet', size.width, size.height);
    expect(y, `${label}: the hand of the cabinet on the wall`).toBeLessThan(floorLineOf(size));
    expect(isIn({ x, y }, only(game, picture, label)), `${label}: the hand of the cabinet on the furniture`).toBe(true);
  }
}

function expectEmblemOverPads(game: Game, start: RoomData): void {
  const size = game.window();
  const label = nameOf(start, size);
  const emblem = only(game, EMBLEM, label);
  const [wall] = game.pictures(CLUB_WALLPAPER);
  expect(wall, `${label}: the wall`).toBeDefined();
  if (wall !== undefined) {
    const { top, height } = boxOf(wall);
    expect(emblem.top + emblem.height, `${label}: the emblem over the pads`).toBeLessThanOrEqual(top + (PADS_TOP / WALL_HEIGHT) * height);
  }
  expect(emblem.top, `${label}: the emblem under the clock`).toBeGreaterThan(clockStripHeight(size.width, size.height));
  expectNear(emblem.width, 120 * scaleOf(size), `${label}: size of the emblem`);
}

// the red circle with its white edge, and the corners of the letter
function expectSignClearOfSettings(game: Game, start: RoomData): void {
  const part = start.room === 'street' ? 'door' : 'leftDoor';
  const picture = sceneAsset(start.room, part, METRO_ENTRANCE);
  const worldStreet = sceneAsset(start.room, 'wallpaper', METRO_WALLPAPER).key === 'tbilisi-sky';
  const svg = svgText(picture);
  const source = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg);
  expect(source, 'the entrance source viewBox').not.toBeNull();
  const discs = [...svg.matchAll(/<circle\b[^>]*>/g)].map(([tag]) => ({ x: numberIn(tag, 'cx'), y: numberIn(tag, 'cy'), radius: numberIn(tag, 'r') }));
  const paths = [...svg.matchAll(/<path\b[^>]*>/g)].flatMap(([tag]) => {
    const color = /fill="#([\da-f]{6})"/i.exec(tag)?.[1];
    if (color === undefined) return [];
    const red = Number.parseInt(color.slice(0, 2), 16);
    if (red <= 1.3 * Number.parseInt(color.slice(2, 4), 16) || red <= 1.3 * Number.parseInt(color.slice(4, 6), 16)) return [];
    return pathBoxes(/\sd="([^"]*)"/.exec(tag)?.[1] ?? '');
  });
  expect(picture.key === METRO_ENTRANCE.key ? discs.length : paths.length, 'actual shapes of the red M sign').toBeGreaterThan(0);
  const inspect = (phase: 'initial' | 'during' | 'final'): void => {
    const size = game.window();
    const label = `${nameOf(start, size)}: ${phase}`;
    const entrance = only(game, picture, label);
    const scale = entrance.width / Number(source?.[1]);
    expect(scale, `${label}: positive source scale`).toBeGreaterThan(0);
    expectNear(entrance.height / Number(source?.[2]), scale, `${label}: unstretched entrance`);
    const { settings } = buttonLayout(size.width, size.height);
    const button = settings.radius + BUTTON_BORDER * scaleOf(size);
    let visibleShapes = 0;
    for (const { x, y, radius } of picture.key === METRO_ENTRANCE.key ? discs : []) {
      const centerX = entrance.left + scale * x;
      const centerY = entrance.top + scale * y;
      const visible = centerX + scale * radius > 0 && centerX - scale * radius < size.width
        && centerY + scale * radius > 0 && centerY - scale * radius < size.height;
      if (visible) visibleShapes += 1;
      if (!worldStreet || visible) {
        const apart = Math.hypot(centerX - settings.x, centerY - settings.y);
        expect(apart, `${label}: from the M to the settings button`).toBeGreaterThanOrEqual(scale * radius + button);
      }
    }
    for (const box of picture.key === METRO_ENTRANCE.key ? [] : paths) {
      const left = entrance.left + box.left * scale;
      const top = entrance.top + box.top * scale;
      const visible = left + box.width * scale > 0 && left < size.width && top + box.height * scale > 0 && top < size.height;
      if (visible) visibleShapes += 1;
      if (!worldStreet || visible) {
        const x = Math.min(Math.max(settings.x, left), left + box.width * scale);
        const y = Math.min(Math.max(settings.y, top), top + box.height * scale);
        expect(Math.hypot(settings.x - x, settings.y - y), `${label}: from the path-based M to settings`).toBeGreaterThanOrEqual(button);
      }
    }
    if (phase === 'final') expect(visibleShapes, `${label}: actual visible sign geometry`).toBeGreaterThan(0);
  };
  inspect('initial');
  approachRendered({
    point: () => portalCenter(portalBox(start.room, part, game.shown()) ?? expect.fail('the entrance aperture must render')),
    personX: () => standingAt(game),
    near: () => {
      const box = portalBox(start.room, part, game.shown()) ?? expect.fail('the entrance aperture must render');
      return portalHand(box, game.shown()) !== undefined;
    },
    hold: (direction, ms) => game.hold(direction, ms, () => inspect('during')),
    window: game.window,
  });
  inspect('final');
}

function signOf(game: Game, label: string): Shown {
  const inventoryCaptions = game.shown().filter(({ kind, text }) => kind === 'text'
    && Object.values(TEXTS).some(({ inventory }) => text.startsWith(`${inventory.title} · `)));
  const [sign, ...more] = game.shown().filter((shown) => shown.kind === 'text' && shown.text !== ''
    && !isSchoolGoal(shown.text) && !inventoryCaptions.includes(shown) && shown.y < game.window().height / 2);
  expect(more, `${label}: more words`).toEqual([]);
  const stationSign = sign ?? expect.fail(`${label}: no sign`);
  for (const hud of [...inventoryCaptions, ...game.shown().filter(({ kind, color, interactive }) =>
    kind === 'rectangle' && color === 0xffffff && interactive)]) {
    expect(overlap(boxOf(hud), boxOf(stationSign)), `${label}: inventory paint stays clear of the actual station sign`).toBe(false);
  }
  return stationSign;
}

function expectSignNoBiggerThanClock(start: RoomData, size: WindowSize): void {
  const game = openGame(start, size);
  game.run(FRAME_MS);
  const label = nameOf(start, size);
  const { fontSize } = signOf(game, label);
  expect(fontSize, `${label}: size of the words`).toBeGreaterThan(0);
  expect(fontSize, `${label}: size of the words against the clock`).toBeLessThanOrEqual(clockPlace(size.width, size.height).fontSize);
}

describe('the door of a train', () => {
  it('covers no window and no pole on a big screen (TECH-135 AC1)', () => {
    for (const start of TRAINS) {
      expectDoorOnPlainWall(openGame(start, BIG), start);
    }
  });

  it('covers no window and no pole in every window shape, also after each of several resizes (TECH-135 AC1)', () => {
    for (const start of TRAINS) {
      const resized = openGame(start, NO_SIZE);
      for (const size of [...WIDE_WINDOWS, IPAD_PORTRAIT, ...TALL_WINDOWS]) {
        expectDoorOnPlainWall(openGame(start, size), start);
        resized.resize(size);
        expectDoorOnPlainWall(resized, start);
      }
    }
  });
});

describe('the four seats of a train', () => {
  it('stand whole beside the door at their place of the wall on a big screen, and the character sits on a free one (TECH-135 AC2)', () => {
    for (const start of TRAINS) {
      expectSeats(start, BIG);
    }
  });

  it('stand there on the biggest screen and on a phone held both ways too (TECH-135 AC2)', () => {
    for (const start of TRAINS) {
      for (const size of [BIGGEST, PHONE_LANDSCAPE, PHONE_PORTRAIT]) {
        expectSeats(start, size);
      }
    }
  });
});

describe('the wall and the floor', () => {
  it('have the scale of the doors on a big screen, whole down to the floor and to both sides (TECH-135 AC3)', () => {
    for (const place of PLACES) {
      expectOneScale(openGame(place.start, BIG), place);
    }
  });

  it('keep that scale in every wide window, also after each of several resizes between wide and tall (TECH-135 AC3)', () => {
    for (const place of PLACES) {
      const resized = openGame(place.start, NO_SIZE);
      for (const size of [VERY_WIDE, IPAD_PORTRAIT, BIGGEST, FOUR_TO_THREE, NO_SIZE, PHONE_LANDSCAPE, VERY_TALL, IPAD_LANDSCAPE, FULL_HD]) {
        resized.resize(size);
        if (WIDE_WINDOWS.includes(size)) {
          expectOneScale(resized, place);
          expectOneScale(openGame(place.start, size), place);
        }
      }
    }
  });
});

describe('the wall of a train on a tall screen', () => {
  it('has the scale of the door, with the ceiling above it and the tunnel lights behind its windows (TECH-135 AC4)', () => {
    for (const start of TRAINS) {
      expectTallTrain(openGame(start, IPAD_PORTRAIT), start);
    }
  });

  it('has them on a phone, in a very tall window and after an iPad turns (TECH-135 AC4)', () => {
    for (const start of TRAINS) {
      for (const size of TALL_WINDOWS) {
        expectTallTrain(openGame(start, size), start);
      }
      const turned = openGame(start, IPAD_LANDSCAPE);
      turned.resize(IPAD_PORTRAIT);
      expectTallTrain(turned, start);
    }
  });
});

describe('the furniture of the kitchen and of the toilet room', () => {
  const ROOMS: readonly { readonly room: RoomData; readonly picture: Picture }[] = [
    { room: { room: 'kitchen' }, picture: KITCHEN_FURNITURE },
    { room: { room: 'toilet' }, picture: TOILET_FURNITURE },
  ];

  it('meets the wall on a tall screen as in a 4:3 window (TECH-135 AC5)', () => {
    for (const { room, picture } of ROOMS) {
      expectFurnitureAtWall(openGame(room, IPAD_PORTRAIT), picture, room);
    }
  });

  it('meets the wall on a phone, in a very tall window and after an iPad turns both ways (TECH-135 AC5)', () => {
    for (const { room, picture } of ROOMS) {
      for (const size of TALL_WINDOWS) {
        expectFurnitureAtWall(openGame(room, size), picture, room);
      }
      const turned = openGame(room, NO_SIZE);
      for (const size of [IPAD_LANDSCAPE, IPAD_PORTRAIT, FOUR_TO_THREE]) {
        turned.resize(size);
        expectFurnitureAtWall(turned, picture, room);
      }
    }
  });
});

describe('the emblem of the club', () => {
  const CLUB: RoomData = { room: 'club', from: 'clubStreet' };

  it('hangs above the blue pads on a tall screen (TECH-135 AC6)', () => {
    expectEmblemOverPads(openGame(CLUB, IPAD_PORTRAIT), CLUB);
  });

  it('hangs above them in every other window, also after each of several resizes (TECH-135 AC6)', () => {
    const resized = openGame(CLUB, NO_SIZE);
    for (const size of [...TALL_WINDOWS, BIG, ...WIDE_WINDOWS]) {
      expectEmblemOverPads(openGame(CLUB, size), CLUB);
      resized.resize(size);
      expectEmblemOverPads(resized, CLUB);
    }
  });
});

describe('the red M of the metro', () => {
  const STREETS: readonly RoomData[] = [
    { room: 'universityStreet', from: 'technicalUniversity' },
    { room: 'street', from: 'ground' },
  ];

  it('is clear of the settings button on both streets (TECH-135 AC7)', () => {
    for (const start of STREETS) {
      expectSignClearOfSettings(openGame(start, BIG), start);
    }
  });

  it('is clear of it in every window shape (TECH-135 AC7)', () => {
    for (const start of STREETS) {
      for (const size of [...WIDE_WINDOWS, IPAD_PORTRAIT, ...TALL_WINDOWS]) {
        expectSignClearOfSettings(openGame(start, size), start);
      }
    }
  });
});

describe('the words on the sign under the clock', () => {
  const SIGNS: readonly RoomData[] = [{ room: 'varketili' }, { room: 'technicalUniversity' }, ...TRAINS];

  it('are no bigger than the clock on a 1440 pixels high screen (TECH-135 AC8)', () => {
    for (const start of SIGNS) {
      expectSignNoBiggerThanClock(start, BIGGEST);
    }
  });

  it('are no bigger than it in any window, and keep their size where they fit (TECH-135 AC8)', () => {
    for (const start of SIGNS) {
      for (const size of [...WIDE_WINDOWS, IPAD_PORTRAIT, ...TALL_WINDOWS]) {
        expectSignNoBiggerThanClock(start, size);
      }
    }
    for (const { width, height } of [...WIDE_WINDOWS, IPAD_PORTRAIT, ...TALL_WINDOWS]) {
      const wanted = Math.min(SIGN_FONT_SIZE * scaleOf({ width, height }), clockPlace(width, height).fontSize);
      expectNear(metroSignPlace(width, height).fontSize, wanted, `the sign in ${width}x${height}`);
    }
  });
});

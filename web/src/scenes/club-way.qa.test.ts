import { describe, expect, it, vi } from 'vitest';
import { nativeHud } from '../qa/school98/native-hud';
import { approachRendered, retreatRendered, portalBox, portalCenter, portalHand, sceneAsset, expectStreetBackdrop, expectPortalFrame, type Approach } from '../qa/club-entrance/fake-game';
import { isMetroRoom, metroPictures } from './metro-rooms';

import {
  CITY_WALLPAPER,
  CLUB_DOOR,
  CLUB_DOOR_OPEN,
  GIRL,
  GIRL_MOVING_FRONT,
  GIRL_MOVING_SIDE,
  MCDONALDS,
  METRO_ENTRANCE,
  METRO_STAIRS,
  MUG,
  STREET_CORNER,
  STREET_FLOOR,
} from '../assets';
import type { Character } from '../character';
import { GAME_CLOCK_KEY, GameClock } from '../game-clock';
import { clockStripHeight } from './clock-place';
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
// in the 400x400 frame of a person the drawing is 240 wide
const DRAWN_WIDTH_SHARE = 240 / 400;
const TOLERANCE = 0.5;
// two pieces of a wall or a floor may lie over each other by this many pixels, so that no line shows between them
const SEAM = 2;
const FRAME_MS = 10;
const FINGER = { id: 1, pointerId: 11 };

const DOOR_WIDTH = 150;
const DOOR_HEIGHT = 330;
const DOOR_GAP = 10;
// between a door and the character that came through it
const BESIDE_DOOR_GAP = 10;

// through the widest window, in frames that keep the test fast
const LONG_WALK_MS = 40_000;
const WALK_FRAME_MS = 500;
const JUMP_MS = 2_000;
// the next place opens within this time after the tap on the hand
const DOOR_TIME_MS = 1_000;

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
type End = 'left' | 'right';

type Shown = {
  readonly kind: 'image' | 'circle' | 'triangle' | 'graphics' | 'text';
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
  flipX?: boolean;
  hitTest?: (point: Point) => boolean;
  readonly listeners: Listener[];
};

type Game = {
  readonly room: () => RoomName | undefined;
  // the places opened after the first one
  readonly opened: () => readonly (RoomName | undefined)[];
  // other screens opened
  readonly starts: readonly string[];
  // what the player sees, back to front
  readonly shown: () => readonly Shown[];
  readonly pictures: (picture: Picture) => readonly Shown[];
  readonly window: () => WindowSize;
  readonly run: (ms: number, frameMs?: number) => void;
  readonly tap: (place: Point) => void;
  readonly hold: (name: ButtonName, ms: number, frameMs?: number) => void;
  readonly resize: (size: WindowSize) => void;
};

const IPAD_LANDSCAPE: WindowSize = { width: 1180, height: 820 };
const IPAD_PORTRAIT: WindowSize = { width: 820, height: 1180 };
const EXTREME_WINDOWS: readonly WindowSize[] = [
  { width: 3840, height: 480 },
  { width: 320, height: 2160 },
];

const PLAYER: Character = { gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 3, kimono: 'white', pet: 'none' };

type Place = { readonly start: RoomData; readonly away: End };

const PLACES: readonly Place[] = [
  { start: { room: 'universityStreet', from: 'technicalUniversity' }, away: 'right' },
  { start: { room: 'clubStreet', from: 'universityStreet' }, away: 'left' },
];

// a door at one end of a place, and the end of the next place where the character comes out
type Way = {
  readonly start: RoomData;
  readonly end: End;
  readonly door: Picture;
  readonly to: RoomName;
  readonly arrivesAt: End;
  readonly arrivalDoor: Picture;
};

const PLATFORM_TO_STREET: Way = {
  start: { room: 'technicalUniversity', from: 'secondTrain' },
  end: 'right',
  door: METRO_STAIRS,
  to: 'universityStreet',
  arrivesAt: 'left',
  arrivalDoor: METRO_ENTRANCE,
};
const STREET_TO_PLATFORM: Way = {
  start: { room: 'universityStreet', from: 'clubStreet' },
  end: 'left',
  door: METRO_ENTRANCE,
  to: 'technicalUniversity',
  arrivesAt: 'right',
  arrivalDoor: METRO_STAIRS,
};
const STREET_TO_CLUB_STREET: Way = {
  start: { room: 'universityStreet', from: 'technicalUniversity' },
  end: 'right',
  door: STREET_CORNER,
  to: 'clubStreet',
  arrivesAt: 'right',
  arrivalDoor: STREET_CORNER,
};
const CLUB_STREET_TO_STREET: Way = {
  start: { room: 'clubStreet', from: 'universityStreet' },
  end: 'right',
  door: STREET_CORNER,
  to: 'universityStreet',
  arrivesAt: 'right',
  arrivalDoor: STREET_CORNER,
};

function otherEnd(end: End): End {
  return end === 'left' ? 'right' : 'left';
}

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
      setDisplaySize: (displayWidth: number, displayHeight: number) => set({ displayWidth, displayHeight }),
      setScale: (x: number, y = x) => set({ displayWidth: x * ownWidth, displayHeight: y * ownHeight }),
      setDepth: (depth: number) => set({ depth }),
      setVisible: (visible: boolean) => set({ visible }),
      setFlipX: (flipX: boolean) => set({ flipX }),
      setAlpha: (alpha: number) => set({ alpha }),
      setInteractive: (area?: object, hit?: (area: object, x: number, y: number) => boolean) => set({ interactive: true,
        ...(area !== undefined && hit !== undefined ? { hitTest: (point: Point) => {
          const box = boxOf(shown);
          return hit(area, (point.x - box.left) * ownWidth / box.width, (point.y - box.top) * ownHeight / box.height);
        } } : {}) }),
      disableInteractive: () => set({ interactive: false }),
      setText: (text: string | number) => set(wordsSize(String(text), shown.fontSize)),
      setFontSize: (size: string | number) => set(wordsSize(shown.text, Number.parseFloat(String(size)))),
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
  // as in Phaser, a hidden object takes no touch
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
  return { left: x - originX * displayWidth, top: y - originY * displayHeight, width: displayWidth, height: displayHeight };
}

function covers(shown: Shown, { x, y }: Point): boolean {
  if (shown.hitTest !== undefined) return shown.hitTest({ x, y });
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

// the left and right edge of the drawing and the line it stands on
function personOf(game: Game): { readonly left: number; readonly right: number; readonly feet: number } {
  const body = [GIRL, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE].flatMap((picture) => game.pictures(picture))[0];
  if (body === undefined) {
    throw new Error(`no character in the place "${game.room()}"`);
  }
  const { left, top, width, height } = boxOf(body);
  const side = (width * (1 - DRAWN_WIDTH_SHARE)) / 2;
  return { left: left + side, right: left + width - side, feet: top + height };
}

function doorAt(game: Game, end: End): Box {
  return portalBox(game.room(), handAt(end), game.shown()) ?? expect.fail('the requested portal must render');
}

function expectDoor(game: Game, picture: Picture, end: End): void {
  const room = game.room();
  const selected = picture === METRO_ENTRANCE && room !== undefined && isMetroRoom(room)
    ? metroPictures(room, 'varketili').find(({ part }) => part === handAt(end))?.asset ?? picture : picture;
  const aperture = doorAt(game, end);
  const there = game
    .pictures(selected)
    .map(boxOf)
    .filter(
      (box) =>
        box.left <= aperture.left + TOLERANCE && box.top <= aperture.top + TOLERANCE &&
        box.left + box.width >= aperture.left + aperture.width - TOLERANCE &&
        box.top + box.height >= aperture.top + aperture.height - TOLERANCE,
    );
  expect(there, `${game.room()}: one picture ${picture.key} at the ${end} end`).toHaveLength(1);
  for (const box of there) expectPortalFrame(box, game.window(), { room: game.room(), end, picture: selected, shown: game.shown() });
}

function isHandShown(game: Game, part: HandName): boolean {
  const box = portalBox(game.room(), part, game.shown());
  const { x, y } = box === undefined ? handPlace(part, game.window().width, game.window().height) : portalHand(box, game.shown()) ?? portalCenter(box);
  return game.shown().some((shown) => shown.kind === 'circle' && shown.interactive && Math.hypot(shown.x - x, shown.y - y) <= TOLERANCE);
}

function tapHand(game: Game, part: HandName): void {
  game.tap(target(game, part).point());
}

function target(game: Game, part: HandName): Approach {
  return {
    point: () => {
      const box = portalBox(game.room(), part, game.shown()) ?? expect.fail('the target aperture must render');
      return portalHand(box, game.shown()) ?? portalCenter(box);
    },
    personX: () => { const body = personOf(game); return (body.left + body.right) / 2; },
    near: () => isHandShown(game, part), hold: game.hold, window: game.window,
  };
}

function walk(game: Game, end: End): void {
  game.hold(end, LONG_WALK_MS, WALK_FRAME_MS);
}

function handAt(end: End): HandName {
  return end === 'left' ? 'leftDoor' : 'door';
}

function expectWayLeadsOn({ start, end, door, to, arrivesAt, arrivalDoor }: Way): void {
  const game = openGame(start);
  expectDoor(game, door, end);
  approachRendered(target(game, handAt(end)));
  expect(isHandShown(game, handAt(end)), `${start.room}: the hand at the ${end} end`).toBe(true);

  tapHand(game, handAt(end));
  game.run(DOOR_TIME_MS);

  expect(game.room(), `behind the ${end} door of ${start.room}`).toBe(to);
  expectDoor(game, arrivalDoor, arrivesAt);
  const { left, right } = personOf(game);
  const doorBox = doorAt(game, arrivesAt);
  const gap = arrivesAt === 'left' ? left - (doorBox.left + doorBox.width) : doorBox.left - right;
  expectNear(gap, BESIDE_DOOR_GAP * scaleOf(game.window()), `${to}: from the door to the character`);
}

// far from the door nothing opens it, and at the door several taps open it once
function expectDoorOnlyInFront({ start, end, door, to }: Way): void {
  const game = openGame(start);
  retreatRendered(target(game, handAt(end)));
  expect(isHandShown(game, handAt(end)), `${start.room}: the hand far from the ${end} door`).toBe(false);
  tapHand(game, handAt(end));
  const box = doorAt(game, end);
  game.tap({ x: box.left + 0.95 * box.width, y: box.top + 0.95 * box.height });
  game.run(DOOR_TIME_MS);
  expect(game.opened(), `${start.room}: places opened from afar`).toEqual([]);

  expectDoor(game, door, end);
  approachRendered(target(game, handAt(end)));
  for (let tap = 0; tap < 4; tap += 1) {
    tapHand(game, handAt(end));
    game.run(100);
  }
  game.run(DOOR_TIME_MS - 400);
  expect(game.opened(), `${start.room}: places opened at the door`).toEqual([to]);
}

function tapDoor(game: Game, end: End): void {
  const box = doorAt(game, end);
  game.tap({ x: box.left + box.width / 2, y: box.top + 0.95 * box.height });
}

// the character in front of the club door
function atClubDoor(): Game {
  const game = openGame(CLUB_STREET_TO_STREET.start);
  expectDoor(game, CLUB_DOOR, 'left');
  approachRendered(target(game, 'leftDoor'));
  expect(isHandShown(game, 'leftDoor'), 'the hand on the club door').toBe(true);
  return game;
}

function expectClubDoorClosed(game: Game, when: string): void {
  expectDoor(game, CLUB_DOOR, 'left');
  expect(game.pictures(CLUB_DOOR_OPEN), `the open club door ${when}`).toEqual([]);
  expect(game.opened(), `places opened ${when}`).toEqual([]);
}

// in the middle between the two doors, in front of the houses and behind the character
function expectMcDonaldsApart(game: Game): void {
  const { width, height } = game.window();
  const label = `McDonald's in ${width}x${height}`;
  const found = game.pictures(MCDONALDS);
  expect(found, label).toHaveLength(1);
  for (const box of found.map(boxOf)) {
    const clubDoor = doorAt(game, 'left');
    const corner = doorAt(game, 'right');
    expectNear(box.left + box.width / 2, (clubDoor.left + clubDoor.width / 2 + corner.left + corner.width / 2) / 2, `${label}: its middle`);
    expectNear(box.top + box.height, (height * FLOOR_TOP) / ROOM_HEIGHT, `${label}: its bottom`);
    expect(box.width, `${label}: wider than a door`).toBeGreaterThan(clubDoor.width);
    expect(box.left, `${label}: right of the club door`).toBeGreaterThan(clubDoor.left + clubDoor.width);
    expect(box.left + box.width, `${label}: left of the corner`).toBeLessThan(corner.left);
  }
  expectDoor(game, CLUB_DOOR, 'left');
  expectDoor(game, STREET_CORNER, 'right');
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

function expectFilled(game: Game): void {
  const { width, height } = game.window();
  const floorTop = (height * FLOOR_TOP) / ROOM_HEIGHT;
  expectStreetBackdrop({ room: game.room(), size: game.window(), pictures: game.pictures });
  const covered = [
    { picture: sceneAsset(game.room(), 'wallpaper', CITY_WALLPAPER), top: 0, bottom: floorTop,
      shape: sceneAsset(game.room(), 'wallpaper', CITY_WALLPAPER).key === 'tbilisi-sky' ? width / floorTop : 800 / 420 },
    { picture: STREET_FLOOR, top: floorTop, bottom: height, shape: 800 / 180 },
  ];
  for (const { picture, ...place } of covered) {
    expectCovered(game.pictures(picture).map(boxOf), { width, ...place }, `${game.room()} in ${width}x${height}: ${picture.key}`);
  }
}

// the houses and the settings button are the only things there
function expectClockStripFree(game: Game): void {
  const { width, height } = game.window();
  const label = `${game.room()} in ${width}x${height}`;
  const strip = clockStripHeight(width, height);
  const { settings, gameSettings } = buttonLayout(width, height);
  const walls = game.pictures(sceneAsset(game.room(), 'wallpaper', CITY_WALLPAPER));
  expect(walls.length, `${label}: ${CITY_WALLPAPER.key}`).toBeGreaterThan(0);
  const over = game
    .shown()
    .filter((shown) => shown.kind !== 'graphics' && (shown.kind !== 'text' || shown.text !== '') && !walls.includes(shown))
    .filter((shown) => Math.hypot(shown.x - settings.x, shown.y - settings.y) > TOLERANCE)
    .filter((shown) => shown.kind !== 'circle' || Math.hypot(shown.x - gameSettings.x, shown.y - gameSettings.y) > TOLERANCE)
    .filter((shown) => boxOf(shown).top < strip - TOLERANCE && boxOf(shown).left < width && boxOf(shown).left + boxOf(shown).width > 0);
  expect(
    over.map(({ kind, key, text, y }) => `${kind} ${key}${text} at ${y}`),
    `${label}: under the clock`,
  ).toEqual([]);
}

describe('the stairs of Technical University', () => {
  it('lead from the right end of the platform up to the street (TECH-127 AC1)', () => {
    expectWayLeadsOn(PLATFORM_TO_STREET);
  });

  it('open only in front of them, and once (TECH-127 AC1)', () => {
    expectDoorOnlyInFront(PLATFORM_TO_STREET);
  });
});

describe('the metro entrance of the first street', () => {
  it('leads back down to the platform, with a corner at the other end of the street (TECH-127 AC2)', () => {
    expectDoor(openGame(STREET_TO_PLATFORM.start), STREET_CORNER, 'right');
    expectWayLeadsOn(STREET_TO_PLATFORM);
  });

  it('opens only in front of it, and once (TECH-127 AC2)', () => {
    expectDoorOnlyInFront(STREET_TO_PLATFORM);
  });
});

describe('the corner', () => {
  it('leads to the right end of the second street and back (TECH-127 AC3)', () => {
    expectWayLeadsOn(STREET_TO_CLUB_STREET);
    expectWayLeadsOn(CLUB_STREET_TO_STREET);
  });

  it('opens on both streets only in front of it, and once (TECH-127 AC3)', () => {
    expectDoorOnlyInFront(STREET_TO_CLUB_STREET);
    expectDoorOnlyInFront(CLUB_STREET_TO_STREET);
  });
});

describe("McDonald's", () => {
  it('stands in the middle of the second street, behind the character (TECH-127 AC4)', () => {
    const game = openGame(CLUB_STREET_TO_STREET.start);
    expectMcDonaldsApart(game);

    const layers = game
      .shown()
      .filter((shown) => [sceneAsset(game.room(), 'wallpaper', CITY_WALLPAPER), MCDONALDS, GIRL].some((picture) => game.pictures(picture).includes(shown)))
      .map(({ key }) => key.replace('room-', ''));
    // the pieces of the houses lie next to each other
    expect(layers.filter((key, index) => key !== layers[index - 1]), 'back to front').toEqual([sceneAsset(game.room(), 'wallpaper', CITY_WALLPAPER).key, MCDONALDS.key, GIRL.key]);
  });

  it('meets neither the club door nor the corner in any window shape (TECH-127 AC4)', () => {
    const game = openGame(CLUB_STREET_TO_STREET.start, { width: 0, height: 0 });
    for (const size of [IPAD_PORTRAIT, IPAD_LANDSCAPE, ...EXTREME_WINDOWS]) {
      game.resize(size);
      expectMcDonaldsApart(game);
    }
  });
});

describe('the club door', () => {
  it('stays closed after a tap on its hand or on the door (TECH-128 AC3)', () => {
    for (const tap of [(game: Game) => tapHand(game, 'leftDoor'), (game: Game) => tapDoor(game, 'left')]) {
      const game = atClubDoor();
      tap(game);
      game.run(FRAME_MS);
      expectClubDoorClosed(game, 'after the tap');

      const { left } = personOf(game);
      game.run(10 * DOOR_TIME_MS);
      game.hold('right', 200);
      expectClubDoorClosed(game, 'after a walk');
      expect(personOf(game).left - left, 'a walk away from the door').toBeGreaterThan(1);
    }
  });

  it('stays closed while the character is far from it (TECH-127 AC5)', () => {
    const game = openGame(CLUB_STREET_TO_STREET.start);
    retreatRendered(target(game, 'leftDoor'));
    expect(isHandShown(game, 'leftDoor'), 'the hand far from the club door').toBe(false);
    tapHand(game, 'leftDoor');
    tapDoor(game, 'left');
    game.run(DOOR_TIME_MS);

    expectDoor(game, CLUB_DOOR, 'left');
    expect(game.pictures(CLUB_DOOR_OPEN), 'the open club door').toEqual([]);
  });

  it('stays closed after several taps, and the corner still leads back (TECH-128 AC3)', () => {
    const game = atClubDoor();
    for (const pause of [50, 50, DOOR_TIME_MS, DOOR_TIME_MS]) {
      tapHand(game, 'leftDoor');
      game.run(pause);
      expectClubDoorClosed(game, 'after another tap');
    }

    approachRendered(target(game, 'door'));
    tapHand(game, 'door');
    game.run(DOOR_TIME_MS);
    expect(game.opened(), 'places opened by the corner').toEqual(['universityStreet']);
  });
});

describe('each street of the way to the club', () => {
  it('fills the window, and the character walks, jumps, carries its thing and opens the settings (TECH-127 AC6)', () => {
    for (const { start, away } of PLACES) {
      const game = openGame({ ...start, carried: 'mug' });
      expectFilled(game);
      expect(game.pictures(MUG), `${start.room}: the carried mug`).toHaveLength(1);
      const before = personOf(game);
      game.hold('up', 160);
      expect(personOf(game).feet, `${start.room}: feet in a jump`).toBeLessThan(before.feet - 1);
      game.run(JUMP_MS);
      expectNear(personOf(game).feet, before.feet, `${start.room}: feet after the jump`);
      game.hold(away, 200);
      const moved = personOf(game).left - before.left;
      expect(away === 'left' ? -moved : moved, `${start.room}: a walk to the ${away}`).toBeGreaterThan(1);

      game.tap(buttonLayout(IPAD_LANDSCAPE.width, IPAD_LANDSCAPE.height).settings);
      expect(game.starts, `${start.room}: screens opened`).toEqual([CHARACTER_SETUP_KEY]);
    }
  });

  it('fills every window shape, also after each of several resizes (TECH-127 AC6)', () => {
    for (const { start } of PLACES) {
      const game = openGame(start, { width: 0, height: 0 });
      for (const size of [IPAD_PORTRAIT, IPAD_LANDSCAPE, ...EXTREME_WINDOWS]) {
        game.resize(size);
        expectFilled(game);
      }
    }
  });

  it('has only its houses or sky under the clock on an iPad (TECH-127 AC7)', () => {
    for (const { start } of PLACES) {
      for (const size of [IPAD_LANDSCAPE, IPAD_PORTRAIT]) {
        expectClockStripFree(openGame(start, size));
      }
    }
  });

  it('has only its houses or sky under the clock in a very wide and a very tall window (TECH-127 AC7)', () => {
    for (const { start } of PLACES) {
      for (const size of EXTREME_WINDOWS) {
        expectClockStripFree(openGame(start, size));
      }
    }
  });
});

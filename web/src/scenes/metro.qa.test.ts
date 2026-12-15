import { afterEach, describe, expect, it, vi } from 'vitest';
import { nativeHud } from '../qa/school98/native-hud';
import { approachRendered, retreatRendered, portalBox, portalCenter, portalHand, sceneAsset, expectStreetBackdrop, expectPortalFrame, type Approach } from '../qa/club-entrance/fake-game';
import { isMetroRoom, metroPictures } from './metro-rooms';

import {
  GIRL,
  GIRL_MOVING_FRONT,
  GIRL_MOVING_SIDE,
  HOUSE_DOOR,
  HOUSE_DOOR_OPEN,
  METRO_ENTRANCE,
  METRO_FLOOR,
  METRO_STAIRS,
  METRO_WALLPAPER,
  MUG,
  PASSAGE_ARCH,
  STREET_FLOOR,
  STREET_WALLPAPER,
  TRAIN,
  TRAIN_DOORS,
  TRAIN_DOORS_OPEN,
  TRAIN_FLOOR,
  TRAIN_WALLPAPER,
} from '../assets';
import type { Character } from '../character';
import { GAME_CLOCK_KEY, GameClock } from '../game-clock';
import { isSchoolGoal } from '../qa/school98/legacy-goal';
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

// of real time: a minute of the game clock takes three seconds
const MINUTE_MS = 3_000;
const MORNING_MS = 8 * 60 * MINUTE_MS;
const TRAIN_PERIOD_MS = 10 * MINUTE_MS;
// moments of the timetable, from the arrival of a train. at one minute a second the first one has no train, and the last one has
const STANDING = 8_000;
const JUST_BEFORE_DEPARTURE = 11_700;
const NO_TRAIN = 20_000;
const DEPARTURE_MS = 4 * MINUTE_MS;
const STOP_MS = 9_000;
// the doors are open in this first part of the time from a station on the way to the next one
const OPEN_MS = 6_000;
const FIRST_RIDE_MS = 8 * STOP_MS;
const SECOND_RIDE_MS = 2 * STOP_MS;
// from the arrival of a train that the player is in
const MOMENT_MS = 300;
const WALK_MS = 1_000;
// a grown man walks 240 units of the room a second, a woman 15 % more
const WALK_UNITS = 276;

const FIRST_STOPS = [
  'Самгори',
  'Исани',
  '300 арагвинцев',
  'Авлабари',
  'Площадь Свободы',
  'Руставели',
  'Марджанишвили',
  'Вокзальная площадь',
];
const SECOND_STOPS = ['Церетели', 'Технический университет'];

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
  readonly sign: () => string;
  // of the game clock
  readonly time: () => string;
  readonly pictures: (picture: Picture) => readonly Shown[];
  readonly window: () => WindowSize;
  // the game clock runs along
  readonly run: (ms: number, frameMs?: number) => void;
  // runs until this moment of the timetable comes
  readonly waitFor: (momentMs: number) => void;
  readonly tap: (place: Point) => void;
  readonly hold: (name: ButtonName, ms: number, frameMs?: number) => void;
  readonly resize: (size: WindowSize) => void;
};

const IPAD_LANDSCAPE: WindowSize = { width: 1180, height: 820 };
const IPAD_PORTRAIT: WindowSize = { width: 820, height: 1180 };
// the character can stand far from the train doors here
const WIDE: WindowSize = { width: 1920, height: 800 };
const EXTREME_WINDOWS: readonly WindowSize[] = [
  { width: 3840, height: 480 },
  { width: 320, height: 2160 },
];

const PLAYER: Character = { gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 3, kimono: 'white', pet: 'none' };

type Place = { readonly room: RoomName; readonly from: RoomName; readonly wallpaper: Picture; readonly floor: Picture; readonly away: End };

const PLACES: readonly Place[] = [
  { room: 'street', from: 'ground', wallpaper: STREET_WALLPAPER, floor: STREET_FLOOR, away: 'right' },
  { room: 'varketili', from: 'street', wallpaper: METRO_WALLPAPER, floor: METRO_FLOOR, away: 'right' },
  { room: 'firstTrain', from: 'varketili', wallpaper: TRAIN_WALLPAPER, floor: TRAIN_FLOOR, away: 'right' },
  { room: 'stationSquare', from: 'passage', wallpaper: METRO_WALLPAPER, floor: METRO_FLOOR, away: 'left' },
  { room: 'passage', from: 'stationSquare', wallpaper: METRO_WALLPAPER, floor: METRO_FLOOR, away: 'right' },
  { room: 'stationSquare2', from: 'passage', wallpaper: METRO_WALLPAPER, floor: METRO_FLOOR, away: 'right' },
  { room: 'secondTrain', from: 'stationSquare2', wallpaper: TRAIN_WALLPAPER, floor: TRAIN_FLOOR, away: 'right' },
  { room: 'technicalUniversity', from: 'secondTrain', wallpaper: METRO_WALLPAPER, floor: METRO_FLOOR, away: 'right' },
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

const HOUSE_TO_STREET: Way = {
  start: { room: 'ground', from: 'lift' },
  end: 'left',
  door: HOUSE_DOOR,
  to: 'street',
  arrivesAt: 'left',
  arrivalDoor: HOUSE_DOOR,
};
const STREET_TO_HOUSE: Way = {
  start: { room: 'street', from: 'varketili' },
  end: 'left',
  door: HOUSE_DOOR,
  to: 'ground',
  arrivesAt: 'left',
  arrivalDoor: HOUSE_DOOR,
};
const STREET_TO_METRO: Way = {
  start: { room: 'street', from: 'ground' },
  end: 'right',
  door: METRO_ENTRANCE,
  to: 'varketili',
  arrivesAt: 'left',
  arrivalDoor: METRO_STAIRS,
};
const METRO_TO_STREET: Way = {
  start: { room: 'varketili', from: 'street' },
  end: 'left',
  door: METRO_STAIRS,
  to: 'street',
  arrivesAt: 'right',
  arrivalDoor: METRO_ENTRANCE,
};
const PASSAGE_WAYS: readonly Way[] = (
  [
    [{ room: 'stationSquare', from: 'firstTrain' }, 'right', 'passage'],
    [{ room: 'passage', from: 'stationSquare' }, 'right', 'stationSquare2'],
    [{ room: 'stationSquare2', from: 'passage' }, 'left', 'passage'],
    [{ room: 'passage', from: 'stationSquare2' }, 'left', 'stationSquare'],
  ] as const
).map(([start, end, to]) => ({ start, end, door: PASSAGE_ARCH, to, arrivesAt: otherEnd(end), arrivalDoor: PASSAGE_ARCH }));

function otherEnd(end: End): End {
  return end === 'left' ? 'right' : 'left';
}

// null is a device where the player has not chosen yet
function chooseLanguage(language: string | null): void {
  vi.stubGlobal('localStorage', { getItem: (key: string) => (key === 'gladius.language' ? language : null), setItem: () => undefined });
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

// the training screen as Phaser runs it, at this moment of the game clock: a restart takes effect after the frame
function openGame(first: RoomData, size: WindowSize = IPAD_LANDSCAPE, dayMs = MORNING_MS): Game {
  const scene = new TrainingScene();
  let updateHud = (): void => undefined;
  const textures = new Map<string, Texture>();
  const opened: (RoomName | undefined)[] = [];
  const starts: string[] = [];
  const clock = new GameClock();
  clock.run(dayMs - MORNING_MS);
  let passedMs = dayMs;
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
    sign: () =>
      visible()
        .filter(({ kind, text, y }) => kind === 'text' && !isSchoolGoal(text) && y < scale.height / 2)
        .map(({ text }) => text)
        .join('\n'),
    time: () => {
      const { hour, minute } = clock.time();
      return `${hour}:${String(minute).padStart(2, '0')}`;
    },
    pictures: ({ url }) => visible().filter(({ kind, key }) => kind === 'image' && url !== '' && textures.get(key)?.url === url),
    window: () => ({ width: scale.width, height: scale.height }),
    run,
    waitFor: (momentMs) => run((momentMs - (passedMs % TRAIN_PERIOD_MS) + TRAIN_PERIOD_MS) % TRAIN_PERIOD_MS),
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
  const box = part === 'trainDoor' ? undefined : portalBox(game.room(), part, game.shown());
  const { x, y } = box === undefined ? handPlace(part, game.window().width, game.window().height) : portalHand(box, game.shown()) ?? portalCenter(box);
  return game.shown().some((shown) => shown.kind === 'circle' && shown.interactive && Math.hypot(shown.x - x, shown.y - y) <= TOLERANCE);
}

function tapHand(game: Game, part: HandName): void {
  game.tap(part === 'trainDoor' ? handPlace(part, game.window().width, game.window().height) : target(game, part).point());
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

// until the train doors are behind the middle of the character
function walkToTrainDoors(game: Game): void {
  const { width, height } = game.window();
  const doors = handPlace('trainDoor', width, height).x;
  for (let step = 0; step < 200; step += 1) {
    const { left, right } = personOf(game);
    const far = doors - (left + right) / 2;
    if (Math.abs(far) < (right - left) / 4) {
      return;
    }
    game.hold(far < 0 ? 'left' : 'right', 50);
  }
}

// the train at the platform, where the player sees it
function trainPlaces(game: Game): readonly number[] {
  return game
    .pictures(TRAIN)
    .map(boxOf)
    .filter(({ left, width }) => left < game.window().width && left + width > 0)
    .map(({ left }) => Math.round(left));
}

// without a train no hand, and at the doors of a standing one a tap boards
function expectBoarding(start: RoomData, train: RoomName): void {
  for (const moment of [STANDING, JUST_BEFORE_DEPARTURE]) {
    const game = openGame(start);
    expect(game.pictures(METRO_WALLPAPER).length, `${start.room}: the platform`).toBeGreaterThan(0);
    walkToTrainDoors(game);
    game.waitFor(moment);
    expect(isHandShown(game, 'trainDoor'), `${start.room}: the hand ${moment} ms after the train came`).toBe(true);

    tapHand(game, 'trainDoor');
    game.run(DOOR_TIME_MS);

    expect(game.room(), `${start.room}: after the tap ${moment} ms after the train came`).toBe(train);
  }
}

function expectNoBoarding(start: RoomData, train: RoomName): void {
  const game = openGame(start, WIDE);
  walk(game, 'right');
  game.waitFor(STANDING);
  expect(trainPlaces(game).length, `${start.room}: the standing train`).toBeGreaterThan(0);
  expect(isHandShown(game, 'trainDoor'), `${start.room}: the hand far from the doors`).toBe(false);
  tapHand(game, 'trainDoor');

  walkToTrainDoors(game);
  game.waitFor(NO_TRAIN);
  expect(isHandShown(game, 'trainDoor'), `${start.room}: the hand without a train`).toBe(false);
  tapHand(game, 'trainDoor');
  game.run(DOOR_TIME_MS);
  expect(game.opened(), `${start.room}: places opened`).toEqual([]);

  game.waitFor(STANDING);
  tapHand(game, 'trainDoor');
  game.run(DOOR_TIME_MS);
  expect(game.opened(), `${start.room}: places opened by the next train`).toEqual([train]);
}

// the stations that the sign names, each once, in their order
function stopsOf(game: Game, rideMs: number, names: readonly string[]): readonly string[] {
  const stops: string[] = [];
  for (let passed = 0; passed < rideMs + MOMENT_MS; passed += 100) {
    game.run(100);
    for (const name of names.filter((station) => game.sign().includes(station))) {
      if (stops.at(-1) !== name) {
        stops.push(name);
      }
    }
  }
  return stops;
}

// a station every nine seconds, with open doors for the first six, and the train is at the last one at this time of the game clock
function expectRideTime(game: Game, stops: readonly string[], arrival: string): void {
  const expectStop = (stop: string | undefined, isOpen: boolean, label: string): void => {
    expect(game.sign(), `${label}: the sign`).toContain(stop);
    expect(isHandShown(game, 'trainDoor'), `${label}: the hand`).toBe(isOpen);
  };
  game.run(STOP_MS - MOMENT_MS);
  stops.forEach((stop, index) => {
    const label = `${game.room()}, stop ${index + 1}`;
    expectStop(stop, false, `${label}, just before it`);
    game.run(2 * MOMENT_MS);
    expectStop(stop, true, `${label}, just after the doors open`);

    const next = stops[index + 1];
    if (next !== undefined) {
      game.run(OPEN_MS - 2 * MOMENT_MS);
      expectStop(stop, true, `${label}, just before the doors close`);
      game.run(2 * MOMENT_MS);
      expectStop(next, false, `${label}, just after the doors close`);
      game.run(STOP_MS - OPEN_MS - 2 * MOMENT_MS);
    }
  });
  expect(game.time(), `${game.room()}: the time at the end`).toBe(arrival);
}

// the doors open at the end, and the train waits for the tap
function expectGettingOff(start: RoomData, rideMs: number, to: RoomName): void {
  const game = openGame(start);
  game.run(rideMs + MOMENT_MS);
  expect(game.pictures(TRAIN_DOORS_OPEN).length, `${start.room}: open doors at the end`).toBeGreaterThan(0);
  expect(isHandShown(game, 'trainDoor'), `${start.room}: the hand at the end`).toBe(true);

  game.run(120_000, WALK_FRAME_MS);
  expect(game.opened(), `${start.room}: places opened without a tap`).toEqual([]);

  tapHand(game, 'trainDoor');
  game.run(DOOR_TIME_MS);
  expect(game.room(), `behind the doors of ${start.room}`).toBe(to);
}

// open at each station on the way, and between the stations closed, where a tap changes nothing
function expectClosedOnTheWay(start: RoomData, rideMs: number): void {
  const game = openGame(start);
  for (let passed = 500; passed < rideMs - MOMENT_MS; passed += 500) {
    game.run(500);
    const sinceStop = passed % STOP_MS;
    // the doors move at these moments
    if (passed >= STOP_MS && (sinceStop === 0 || sinceStop === OPEN_MS)) {
      continue;
    }
    const isOpen = passed > STOP_MS && sinceStop < OPEN_MS;
    const label = `${start.room} after ${passed} ms`;
    expect(game.pictures(TRAIN_DOORS).length > 0, `${label}: closed doors`).toBe(!isOpen);
    expect(game.pictures(TRAIN_DOORS_OPEN).length > 0, `${label}: open doors`).toBe(isOpen);
    expect(isHandShown(game, 'trainDoor'), `${label}: the hand`).toBe(isOpen);
    if (!isOpen) {
      tapHand(game, 'trainDoor');
    }
  }
  expect(game.opened(), `${start.room}: places opened between the stations`).toEqual([]);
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

function expectFilled(game: Game, { room, wallpaper, floor }: Place): void {
  const { width, height } = game.window();
  const floorTop = (height * FLOOR_TOP) / ROOM_HEIGHT;
  expectStreetBackdrop({ room, size: game.window(), pictures: game.pictures });
  // the wall of a train has the scale of its doors, with the ceiling above it
  const wallTop = wallpaper === TRAIN_WALLPAPER ? floorTop - FLOOR_TOP * scaleOf({ width, height }) : 0;
  const covered = [
    { picture: sceneAsset(room, 'wallpaper', wallpaper), top: wallTop, bottom: floorTop,
      shape: sceneAsset(room, 'wallpaper', wallpaper).key === 'tbilisi-sky' ? width / floorTop : 800 / 420 },
    { picture: floor, top: floorTop, bottom: height, shape: 800 / 180 },
  ];
  for (const { picture, ...place } of covered) {
    expectCovered(game.pictures(picture).map(boxOf), { width, ...place }, `${room} in ${width}x${height}: ${picture.key}`);
  }
}

// the wall or the sky and the settings button are the only things there, during ten minutes of the game clock
function expectClockStripFree(game: Game, { room, wallpaper }: Place): void {
  const { width, height } = game.window();
  const strip = clockStripHeight(width, height);
  const { settings, gameSettings } = buttonLayout(width, height);
  for (let moment = 0; moment < TRAIN_PERIOD_MS; moment += 1_500) {
    const label = `${room} in ${width}x${height} after ${moment} ms`;
    const walls = game.pictures(sceneAsset(room, 'wallpaper', wallpaper));
    expect(walls.length, `${label}: ${wallpaper.key}`).toBeGreaterThan(0);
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
    game.run(1_500, 300);
  }
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the house door', () => {
  it('leads from the left end of the ground floor out to the street (TECH-126 AC1)', () => {
    expectWayLeadsOn(HOUSE_TO_STREET);

    const game = openGame(HOUSE_TO_STREET.start);
    walk(game, 'left');
    tapHand(game, 'leftDoor');
    game.run(FRAME_MS);
    expectDoor(game, HOUSE_DOOR_OPEN, 'left');
  });

  it('of the ground floor opens only in front of it, and once (TECH-126 AC1)', () => {
    expectDoorOnlyInFront(HOUSE_TO_STREET);
  });

  it('leads from the street back inside, with the metro at the other end of the street (TECH-126 AC2)', () => {
    expectDoor(openGame(STREET_TO_HOUSE.start), METRO_ENTRANCE, 'right');
    expectWayLeadsOn(STREET_TO_HOUSE);
  });

  it('of the street opens only in front of it, and once (TECH-126 AC2)', () => {
    expectDoorOnlyInFront(STREET_TO_HOUSE);
  });
});

describe('the metro entrance', () => {
  it('leads down to Varketili, and the stairs there lead back up (TECH-126 AC3)', () => {
    expectWayLeadsOn(STREET_TO_METRO);
    expectWayLeadsOn(METRO_TO_STREET);
  });

  it('and the stairs open only in front of them, and once (TECH-126 AC3)', () => {
    expectDoorOnlyInFront(STREET_TO_METRO);
    expectDoorOnlyInFront(METRO_TO_STREET);
  });
});

describe('the passage', () => {
  it('leads from Station Square to the second platform and back (TECH-126 AC9)', () => {
    for (const way of PASSAGE_WAYS) {
      expectWayLeadsOn(way);
    }
  });

  it('opens at each end only in front of it, and once (TECH-126 AC9)', () => {
    for (const way of PASSAGE_WAYS) {
      expectDoorOnlyInFront(way);
    }
  });
});

describe('a platform', () => {
  it('names the station and the next train, and goes on with the clock (TECH-126 AC4)', () => {
    chooseLanguage('ru');
    for (const { start, name } of [
      { start: METRO_TO_STREET.start, name: 'Варкетили' },
      { start: { room: 'stationSquare2', from: 'passage' } as const, name: 'Вокзальная площадь' },
    ]) {
      const game = openGame(start);
      for (const { moment, time } of [
        { moment: STANDING, time: '8:00' },
        { moment: NO_TRAIN, time: '8:10' },
        { moment: JUST_BEFORE_DEPARTURE, time: '8:10' },
        { moment: NO_TRAIN, time: '8:20' },
      ]) {
        game.waitFor(moment);
        expect(game.sign(), `${start.room} before the train of ${time}: station`).toContain(name);
        expect(game.sign().match(/\d+:\d\d/g), `${start.room}: time of the train`).toEqual([time]);
      }
    }
  });

  it('names the train of 0:00 late in the evening (TECH-126 AC4)', () => {
    const game = openGame(METRO_TO_STREET.start, IPAD_LANDSCAPE, (23 * 60 + 57) * MINUTE_MS);
    game.run(FRAME_MS);

    expect(game.sign().match(/\d+:\d\d/g)).toEqual(['0:00']);
  });

  it('shows a train that slides in, stands with open doors and leaves, every ten minutes (TECH-126 AC5)', () => {
    for (const room of ['varketili', 'stationSquare2'] as const) {
      const game = openGame({ room, from: room === 'varketili' ? 'street' : 'passage' });
      const arriving = new Set<number>();
      game.run(50);
      for (let moment = 50; moment < 2 * TRAIN_PERIOD_MS; moment += 100) {
        const sinceTrain = moment % TRAIN_PERIOD_MS;
        const label = `${room} ${moment} ms after 8:00`;
        const isStanding = sinceTrain < DEPARTURE_MS;
        expect(game.pictures(TRAIN_DOORS_OPEN).length > 0, `${label}: open doors`).toBe(isStanding);
        if (isStanding) {
          expect(trainPlaces(game).length, `${label}: the train`).toBeGreaterThan(0);
        } else if (sinceTrain > 5 * MINUTE_MS && sinceTrain < 9 * MINUTE_MS) {
          expect(trainPlaces(game), `${label}: the train`).toEqual([]);
        } else if (sinceTrain > 9 * MINUTE_MS) {
          trainPlaces(game).forEach((left) => arriving.add(left));
        }
        game.run(100);
      }
      expect(arriving.size, `${room}: places of the arriving train`).toBeGreaterThan(2);
    }
  });

  it('lets the player board while the train stands, until just before it leaves (TECH-126 AC6)', () => {
    expectBoarding(METRO_TO_STREET.start, 'firstTrain');
  });

  it('shows no hand and takes no tap without a train or far from its doors (TECH-126 AC6)', () => {
    expectNoBoarding(METRO_TO_STREET.start, 'firstTrain');
  });

  it('of the second train lets the player board only while it stands (TECH-126 AC10)', () => {
    expectBoarding({ room: 'stationSquare2', from: 'passage' }, 'secondTrain');
    expectNoBoarding({ room: 'stationSquare2', from: 'passage' }, 'secondTrain');
  });
});

describe('the first train', () => {
  const START: RoomData = { room: 'firstTrain', from: 'varketili' };

  it('names its 8 stops in order, the last one Station Square (TECH-126 AC7)', () => {
    chooseLanguage('ru');

    expect(stopsOf(openGame(START), FIRST_RIDE_MS, ['Варкетили', ...FIRST_STOPS])).toEqual(FIRST_STOPS);
  });

  it('takes nine real seconds to each stop, and 24 minutes of the clock (TECH-129 AC6)', () => {
    chooseLanguage('ru');

    expectRideTime(openGame(START), FIRST_STOPS, '8:24');
  });

  it('keeps its time over midnight, also while it waits at the last stop (TECH-129 AC6)', () => {
    chooseLanguage('ru');
    expectRideTime(openGame(START, IPAD_LANDSCAPE, (23 * 60 + 50) * MINUTE_MS), FIRST_STOPS, '0:14');

    const game = openGame(START, IPAD_LANDSCAPE, (23 * 60 + 30) * MINUTE_MS);
    expectRideTime(game, FIRST_STOPS, '23:54');
    game.run(TRAIN_PERIOD_MS, WALK_FRAME_MS);
    expect(game.time(), 'the time after the wait').toBe('0:04');
    expect(game.sign(), 'the sign after the wait').toContain(FIRST_STOPS.at(-1));
    expect(isHandShown(game, 'trainDoor'), 'the hand after the wait').toBe(true);
  });

  it('opens its doors at the last stop and waits until the player gets off (TECH-126 AC8)', () => {
    expectGettingOff(START, FIRST_RIDE_MS, 'stationSquare');
  });

  it('keeps its doors closed on the way, also after taps (TECH-126 AC8)', () => {
    expectClosedOnTheWay(START, FIRST_RIDE_MS);
  });
});

describe('the second train', () => {
  const START: RoomData = { room: 'secondTrain', from: 'stationSquare2' };

  it('names its 2 stops and lets the player off at Technical University (TECH-126 AC10)', () => {
    chooseLanguage('ru');
    const game = openGame(START);

    expect(stopsOf(game, SECOND_RIDE_MS, ['Вокзальная площадь', ...SECOND_STOPS])).toEqual(SECOND_STOPS);

    expectGettingOff(START, SECOND_RIDE_MS, 'technicalUniversity');
    expect(openGame({ room: 'technicalUniversity', from: 'secondTrain' }).sign()).toContain('Технический университет');
  });

  it('takes nine real seconds to each stop, and 6 minutes of the clock (TECH-129 AC6)', () => {
    chooseLanguage('ru');

    expectRideTime(openGame(START), SECOND_STOPS, '8:06');
  });

  it('keeps its doors closed on the way, also after taps (TECH-126 AC10)', () => {
    expectClosedOnTheWay(START, SECOND_RIDE_MS);
  });
});

describe('the slow clock', () => {
  it('lets the character walk as fast as ever (TECH-129 AC7)', () => {
    const game = openGame(STREET_TO_METRO.start);
    const startDoor = doorAt(game, 'left');
    const left = personOf(game).left - startDoor.left - startDoor.width / 2;

    game.hold('right', WALK_MS);

    const endDoor = doorAt(game, 'left');
    expectNear(personOf(game).left - endDoor.left - endDoor.width / 2 - left, WALK_UNITS * scaleOf(IPAD_LANDSCAPE), 'a walk of a second');
    expect(game.time(), 'the time after the walk').toBe('8:00');
  });

  it('opens a door half a second after the tap, and no sooner (TECH-129 AC7)', () => {
    const game = openGame(STREET_TO_METRO.start);
    const approachMs = approachRendered(target(game, 'door'));
    game.run(LONG_WALK_MS - approachMs);
    tapHand(game, 'door');

    game.run(400);
    expect(game.room(), 'just before half a second').toBe('street');

    game.run(200);
    expect(game.room(), 'just after half a second').toBe('varketili');
    // 40.6 seconds
    expect(game.time(), 'the time behind the door').toBe('8:13');
  });

  it('lets the lift pass one floor a second (TECH-129 AC7)', () => {
    const game = openGame({ room: 'lift', from: 'corridor' });

    game.run(PLAYER.floor * 1_000 - MOMENT_MS);
    expect(game.sign(), 'just before the ground floor').toBe('1');
    expect(game.time(), 'the time just before the ground floor').toBe('8:00');

    game.run(2 * MOMENT_MS);
    expect(game.sign(), 'on the ground floor').toBe('0');
    expect(game.time(), 'the time on the ground floor').toBe('8:01');
  });
});

describe('a sign', () => {
  it('is in the chosen language, and in Georgian without a known one (TECH-126 AC11)', () => {
    for (const { language, name } of [
      { language: 'ru', name: 'Варкетили' },
      { language: 'uk', name: 'Варкетілі' },
      { language: 'en', name: 'Varketili' },
      { language: 'ka', name: 'ვარკეთილი' },
      { language: null, name: 'ვარკეთილი' },
      { language: 'de', name: 'ვარკეთილი' },
    ]) {
      chooseLanguage(language);

      expect(openGame(METRO_TO_STREET.start).sign(), `language ${language}`).toContain(name);
    }
  });
});

describe('every new place', () => {
  it('fills the window, and the character walks, jumps, carries its thing and opens the settings (TECH-126 AC12)', () => {
    for (const place of PLACES) {
      const { room, from, away } = place;
      const game = openGame({ room, from, carried: 'mug' });
      expectFilled(game, place);
      expect(game.pictures(MUG), `${room}: the carried mug`).toHaveLength(1);
      const start = personOf(game);
      game.hold('up', 160);
      expect(personOf(game).feet, `${room}: feet in a jump`).toBeLessThan(start.feet - 1);
      game.run(JUMP_MS);
      expectNear(personOf(game).feet, start.feet, `${room}: feet after the jump`);
      game.hold(away, 200);
      const moved = personOf(game).left - start.left;
      expect(away === 'left' ? -moved : moved, `${room}: a walk to the ${away}`).toBeGreaterThan(1);

      game.tap(buttonLayout(IPAD_LANDSCAPE.width, IPAD_LANDSCAPE.height).settings);
      expect(game.starts, `${room}: screens opened`).toEqual([CHARACTER_SETUP_KEY]);
    }
  });

  it('fills every window shape, also after each of several resizes (TECH-126 AC12)', () => {
    for (const place of PLACES) {
      const game = openGame({ room: place.room, from: place.from }, { width: 0, height: 0 });
      for (const size of [IPAD_PORTRAIT, IPAD_LANDSCAPE, ...EXTREME_WINDOWS]) {
        game.resize(size);
        expectFilled(game, place);
      }
    }
  });

  it('has only its wall or sky under the clock on an iPad (TECH-126 AC13)', () => {
    for (const place of PLACES) {
      for (const size of [IPAD_LANDSCAPE, IPAD_PORTRAIT]) {
        expectClockStripFree(openGame({ room: place.room, from: place.from }, size), place);
      }
    }
  });

  it('has only its wall or sky under the clock in a very wide and a very tall window (TECH-126 AC13)', () => {
    for (const place of PLACES) {
      for (const size of EXTREME_WINDOWS) {
        expectClockStripFree(openGame({ room: place.room, from: place.from }, size), place);
      }
    }
  });
});

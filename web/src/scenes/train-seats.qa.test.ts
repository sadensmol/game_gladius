import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  GIRL,
  GIRL_GI,
  GIRL_GI_SITTING,
  GIRL_HOME_CLOTHES_SITTING,
  GIRL_MOVING_FRONT,
  GIRL_MOVING_SIDE,
  GIRL_SITTING,
  MUG,
  PASSENGERS,
  TRAIN_BENCHES,
  TRAIN_DOORS_OPEN,
} from '../assets';
import type { Character } from '../character';
import { GAME_CLOCK_KEY, GameClock } from '../game-clock';
import { clockStripHeight } from './clock-place';
import { boardPassengers, TRAIN_SEATS, type TrainSeat, trainSeatBox } from './train-seats';
import { type ButtonName, buttonLayout, handPlace, TrainingScene } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown', SLEEP: 'sleep', WAKE: 'wake' } },
  Scene: class {},
}));

const CHARACTER_KEY = 'character';
const CHARACTER_SETUP_KEY = 'character-setup';
const ROOM_WIDTH = 800;
const ROOM_HEIGHT = 600;
const FLOOR_TOP = 420;
// the doors of a train, in the middle of the window
const TRAIN_DOORS_WIDTH = 170;
// in the 400x400 frame of a person: the drawing is 240 wide, and the hips and the lap are this far down
const DRAWN_WIDTH_SHARE = 240 / 400;
const HIP_SHARE = 262 / 400;
const LAP_SHARE = { top: 0.5, bottom: 0.8 };
const TOLERANCE = 0.5;
const FRAME_MS = 10;
// of a long ride, to keep the test fast
const RIDE_FRAME_MS = 100;
const FINGER = { id: 1, pointerId: 11 };

// the next place opens within this time after the tap on the hand
const DOOR_TIME_MS = 1_000;
// longer than any ride
const LONG_RIDE_MS = 300_000;
const MEASURED_MS = 1_000;
const SEATED_PACE = 4;
// the tap, the getting up and the end of the ride are each on a frame
const RIDE_TOLERANCE_MS = 3 * SEATED_PACE * FRAME_MS;
// enough for each seat to be free and to be taken
const MANY_BOARDINGS = 60;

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
  // all words on the screen
  readonly sign: () => string;
  readonly pictures: (picture: Picture) => readonly Shown[];
  readonly window: () => WindowSize;
  readonly clock: GameClock;
  // the real time since the game opened
  readonly passedMs: () => number;
  // the game clock runs along
  readonly run: (ms: number, frameMs?: number) => void;
  readonly tap: (place: Point) => void;
  readonly hold: (name: ButtonName, ms: number) => void;
  readonly resize: (size: WindowSize) => void;
  // the training screen again, with the same clock
  readonly reopen: (data: RoomData) => void;
  readonly wake: () => void;
};

type TrainRoom = 'firstTrain' | 'secondTrain';

const IPAD_LANDSCAPE: WindowSize = { width: 1180, height: 820 };
const IPAD_PORTRAIT: WindowSize = { width: 820, height: 1180 };
const OTHER_WINDOWS: readonly WindowSize[] = [
  IPAD_PORTRAIT,
  { width: 1920, height: 1080 },
  { width: 3840, height: 480 },
  { width: 320, height: 2160 },
  { width: 400, height: 300 },
];

const PLAYER: Character = { gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 3, kimono: 'white', pet: 'none' };

const TRAINS: readonly TrainRoom[] = ['firstTrain', 'secondTrain'];
const FROM: Readonly<Record<TrainRoom, RoomName>> = { firstTrain: 'varketili', secondTrain: 'stationSquare2' };
const LAST_STATION: Readonly<Record<TrainRoom, RoomName>> = { firstTrain: 'stationSquare', secondTrain: 'technicalUniversity' };
const STOPS: Readonly<Record<TrainRoom, readonly string[]>> = { firstTrain: FIRST_STOPS, secondTrain: SECOND_STOPS };

function chooseRussian(): void {
  vi.stubGlobal('localStorage', { getItem: (key: string) => (key === 'gladius.language' ? 'ru' : null), setItem: () => undefined });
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
      setInteractive: () => set({ interactive: true }),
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

// the training screen as Phaser runs it, at 8:00 on Monday: a restart or another screen takes effect after the frame
function openGame(first: RoomData, size: WindowSize = IPAD_LANDSCAPE): Game {
  const scene = new TrainingScene();
  const textures = new Map<string, Texture>();
  const opened: (RoomName | undefined)[] = [];
  const starts: string[] = [];
  const clock = new GameClock();
  let passedMs = 0;
  let data = first;
  let next: 'restart' | 'other screen' | undefined;
  let isOpen = true;
  let objects: Shown[] = [];
  let resizeListeners: Handler[] = [];
  let shutdownListeners: Handler[] = [];
  let wakeListeners: Handler[] = [];
  let sleeping = false;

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
    if (event === 'wake') wakeListeners.push(handler);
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
        start: (key: string) => {
          starts.push(key);
          next = 'other screen';
        },
        sleep: () => { sleeping = true; },
        launch: (key: string) => { starts.push(key); },
        restart: (nextData?: RoomData) => {
          opened.push(nextData?.room);
          data = nextData ?? data;
          next = 'restart';
        },
      }),
      registry: { get: (key: string) => registry.get(key), has: (key: string) => registry.has(key) },
    });
    scene.preload();
    scene.create(data);
  };
  open();

  const visible = (): readonly Shown[] => objects.filter((shown) => shown.visible).sort((a, b) => a.depth - b.depth);
  const run = (ms: number, longestFrameMs = FRAME_MS): void => {
    for (let passed = 0; passed < ms; passed += longestFrameMs) {
      const frameMs = Math.min(longestFrameMs, ms - passed);
      if (!sleeping) clock.run(frameMs);
      passedMs += frameMs;
      if (isOpen && !sleeping) {
        scene.update(passedMs, frameMs);
      }
      if (next !== undefined) {
        isOpen = next === 'restart';
        next = undefined;
        const leaving = shutdownListeners;
        shutdownListeners = [];
        for (const handler of leaving) {
          handler();
        }
        objects = [];
        if (isOpen) {
          open();
        }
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
        .filter(({ kind }) => kind === 'text')
        .map(({ text }) => text)
        .join('\n'),
    pictures: ({ url }) => visible().filter(({ kind, key }) => kind === 'image' && url !== '' && textures.get(key)?.url === url),
    window: () => ({ width: scale.width, height: scale.height }),
    clock,
    passedMs: () => passedMs,
    run,
    tap: (place) => {
      const target = touched(place);
      fire(target, ['pointerdown']);
      fire(target, ['pointerup', 'pointerout']);
    },
    hold: (name, ms) => {
      const button = touched(buttonLayout(scale.width, scale.height)[name]);
      expect(button, `a button "${name}" to tap`).toBeDefined();
      fire(button, ['pointerdown']);
      run(ms);
      fire(button, ['pointerup', 'pointerout']);
    },
    resize: (newSize) => {
      Object.assign(scale, newSize);
      for (const handler of [...resizeListeners]) {
        handler({ ...newSize });
      }
    },
    reopen: (nextData) => {
      if (isOpen) for (const handler of shutdownListeners) handler();
      shutdownListeners = [];
      wakeListeners = [];
      sleeping = false;
      data = nextData;
      isOpen = true;
      open();
    },
    wake: () => {
      sleeping = false;
      for (const handler of wakeListeners) handler();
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

function scaleOf({ width, height }: WindowSize): number {
  return Math.min(width / ROOM_WIDTH, height / ROOM_HEIGHT);
}

function expectNear(actual: number, expected: number, label: string): void {
  expect(Math.abs(actual - expected), `${label}: ${actual} against ${expected}`).toBeLessThanOrEqual(TOLERANCE);
}

function isHandShown(game: Game, part: HandName): boolean {
  const { width, height } = game.window();
  const { x, y } = handPlace(part, width, height);
  return game.shown().some((shown) => shown.kind === 'circle' && shown.interactive && Math.hypot(shown.x - x, shown.y - y) <= TOLERANCE);
}

function tapHand(game: Game, part: HandName): void {
  const { width, height } = game.window();
  game.tap(handPlace(part, width, height));
}

function walkingPersonOf(game: Game): Shown {
  const body = [GIRL, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE].flatMap((picture) => game.pictures(picture))[0];
  if (body === undefined) {
    return expect.fail(`no standing or walking character in the place "${game.room()}"`);
  }
  return body;
}

function middleOf(shown: Shown): number {
  const { left, width } = boxOf(shown);
  return left + width / 2;
}

function standingAt(game: Game): number {
  return middleOf(walkingPersonOf(game));
}

function seatOf(game: Game, seat: TrainSeat): Box {
  const { width, height } = game.window();
  const box = trainSeatBox(seat, width, height);
  return { left: box.x, top: box.y, width: box.width, height: box.height };
}

function isOver({ left, width }: Box, x: number): boolean {
  return x > left && x < left + width;
}

function passengersOf(game: Game): readonly Shown[] {
  return PASSENGERS.flatMap((picture) => game.pictures(picture));
}

// the seat under each sitting person
function takenSeats(game: Game): readonly TrainSeat[] {
  return passengersOf(game).flatMap((person) => TRAIN_SEATS.filter((seat) => isOver(seatOf(game, seat), middleOf(person))));
}

function freeSeats(game: Game): readonly TrainSeat[] {
  const taken = takenSeats(game);
  return TRAIN_SEATS.filter((seat) => !taken.includes(seat));
}

// two or three of the four seats hold a person, each another one
function expectPassengers(game: Game, label: string): void {
  const people = passengersOf(game);
  expect([2, 3], `${label}: sitting people`).toContain(people.length);
  expect(new Set(people.map(({ key }) => key)).size, `${label}: different people`).toBe(people.length);
  const taken = takenSeats(game);
  expect(taken, `${label}: one person on each taken seat`).toHaveLength(people.length);
  expect(new Set(taken).size, `${label}: taken seats`).toBe(people.length);
}

function board(train: TrainRoom, size?: WindowSize, carried?: RoomData['carried']): Game {
  return openGame({ room: train, from: FROM[train], kimonoOn: true, carried }, size);
}

// boards until the people leave this seat free, or take it
function boardWith(seat: TrainSeat, state: 'free' | 'taken', train: TrainRoom, size?: WindowSize, carried?: RoomData['carried']): Game {
  for (let boarding = 0; boarding < MANY_BOARDINGS; boarding += 1) {
    const game = board(train, size, carried);
    expectPassengers(game, `${train}, boarding ${boarding}`);
    if (takenSeats(game).includes(seat) === (state === 'taken')) {
      return game;
    }
  }
  return expect.fail(`${train}: ${seat} is never ${state}`);
}

// until the character is in front of this place, or at the edge of the window
function walkTo(game: Game, x: number): void {
  for (let step = 0; step < 300; step += 1) {
    const before = standingAt(game);
    const far = x - before;
    if (Math.abs(far) < 20 * scaleOf(game.window())) {
      break;
    }
    game.hold(far < 0 ? 'left' : 'right', 50);
    if (standingAt(game) === before) {
      break;
    }
  }
  game.run(FRAME_MS);
}

function walkToSeat(game: Game, seat: TrainSeat): void {
  const { left, width } = seatOf(game, seat);
  walkTo(game, left + width / 2);
}

function walkToDoors(game: Game): void {
  walkTo(game, game.window().width / 2);
}

function labelOf(game: Game, seat: TrainSeat): string {
  const { width, height } = game.window();
  return `${game.room()}, ${seat} in ${width}x${height}`;
}

function sitOn(game: Game, seat: TrainSeat): void {
  walkToSeat(game, seat);
  expect(isHandShown(game, seat), `${labelOf(game, seat)}: the hand`).toBe(true);
  tapHand(game, seat);
  game.run(FRAME_MS);
  expect(game.pictures(GIRL_SITTING), `${labelOf(game, seat)}: the sitting character`).toHaveLength(1);
}

function getUpFrom(game: Game, seat: TrainSeat): void {
  tapHand(game, seat);
  game.run(FRAME_MS);
  expect(game.pictures(GIRL_SITTING), `${labelOf(game, seat)}: the sitting character after it gets up`).toEqual([]);
}

// in front of a free seat, and where the character stands there
function boardAndWalkToSeat(train: TrainRoom): { readonly game: Game; readonly seat: TrainSeat; readonly place: number } {
  const game = board(train);
  expectPassengers(game, train);
  const seat = freeSeats(game)[0] ?? expect.fail(`${train}: no free seat`);
  walkToSeat(game, seat);
  return { game, seat, place: standingAt(game) };
}

function only(game: Game, picture: Picture, label: string): Shown {
  const [shown, ...others] = game.pictures(picture);
  expect(others, `${label}: more pictures ${picture.key}`).toEqual([]);
  return shown ?? expect.fail(`${label}: no picture ${picture.key}`);
}

function expectSeated(game: Game, seat: TrainSeat): void {
  const label = labelOf(game, seat);
  const box = seatOf(game, seat);
  const person = [only(game, GIRL_SITTING, label), only(game, GIRL_GI_SITTING, `${label}: the kimono`)];
  for (const picture of [GIRL, GIRL_GI, GIRL_HOME_CLOTHES_SITTING, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE]) {
    expect(game.pictures(picture), `${label}: ${picture.key}`).toEqual([]);
  }
  const order = game.shown();
  for (const shown of person) {
    const { top, height } = boxOf(shown);
    const hips = top + HIP_SHARE * height;
    expect(Math.abs(middleOf(shown) - (box.left + box.width / 2)), `${label}: to the middle of the seat`).toBeLessThan(box.width / 10);
    expect(hips, `${label}: the hips under the top of the seat`).toBeGreaterThan(box.top);
    expect(hips, `${label}: the hips over the bottom of the seat`).toBeLessThan(box.top + box.height);
    for (const behind of [...game.pictures(TRAIN_BENCHES), ...passengersOf(game)]) {
      expect(order.indexOf(shown), `${label}: in front of ${behind.key}`).toBeGreaterThan(order.indexOf(behind));
    }
  }
}

function expectOnLap(game: Game, thing: Picture, label: string): void {
  const body = only(game, GIRL_SITTING, label);
  const { left, top, width, height } = boxOf(body);
  const carried = boxOf(only(game, thing, label));
  const middle = { x: carried.left + carried.width / 2, y: carried.top + carried.height / 2 };
  expect(Math.abs(middle.x - (left + width / 2)), `${label}: ${thing.key} in the middle of the character`).toBeLessThan(width / 20);
  expect((middle.y - top) / height, `${label}: ${thing.key} under the chest`).toBeGreaterThan(LAP_SHARE.top);
  expect((middle.y - top) / height, `${label}: ${thing.key} over the feet`).toBeLessThan(LAP_SHARE.bottom);
}

// every hand, without the round buttons of the screen
function handsOf(game: Game): readonly Shown[] {
  const { width, height } = game.window();
  const buttons = Object.values(buttonLayout(width, height));
  return game
    .shown()
    .filter(({ kind, interactive }) => kind === 'circle' && interactive)
    .filter(({ x, y }) => !buttons.some((button) => Math.hypot(button.x - x, button.y - y) <= TOLERANCE));
}

function hasOpenDoors(game: Game): boolean {
  return game.pictures(TRAIN_DOORS_OPEN).length > 0;
}

// the doors also open at each station on the way
function isAtLastStation(game: Game, train: TrainRoom): boolean {
  const last = STOPS[train].at(-1) ?? expect.fail(`${train}: no stations`);
  return hasOpenDoors(game) && game.sign().includes(last);
}

// until the doors open at the last station or the game has run this long; the stations of the sign on the way, each once, in their order
function ride(game: Game, train: TrainRoom, endMs: number): readonly string[] {
  const stops: string[] = [];
  for (;;) {
    for (const name of STOPS[train].filter((station) => game.sign().includes(station))) {
      if (stops.at(-1) !== name) {
        stops.push(name);
      }
    }
    if (isAtLastStation(game, train) || game.passedMs() >= endMs) {
      return stops;
    }
    game.run(Math.min(RIDE_FRAME_MS, endMs - game.passedMs()), RIDE_FRAME_MS);
  }
}

function rideToTheEnd(game: Game, train: TrainRoom): void {
  ride(game, train, LONG_RIDE_MS);
  expect(isAtLastStation(game, train), `${train}: open doors at the last station`).toBe(true);
}

// the real time of a ride without a seat, to one frame
function usualRideMs(train: TrainRoom): number {
  const rough = board(train);
  rideToTheEnd(rough, train);
  const exact = board(train);
  ride(exact, train, rough.passedMs() - RIDE_FRAME_MS);
  expect(hasOpenDoors(exact), `${train}: open doors before the end`).toBe(false);
  while (!hasOpenDoors(exact) && exact.passedMs() < rough.passedMs()) {
    exact.run(FRAME_MS);
  }
  return exact.passedMs();
}

// every station on the sign, and the doors open at this moment, not sooner and not later
function expectArrival(game: Game, train: TrainRoom, { atMs, toleranceMs }: { readonly atMs: number; readonly toleranceMs: number }): void {
  expect(ride(game, train, atMs - toleranceMs), `${train}: stations on the sign`).toEqual(STOPS[train]);
  expect(hasOpenDoors(game), `${train}: open doors before ${atMs} ms`).toBe(false);
  game.run(2 * toleranceMs);
  expect(hasOpenDoors(game), `${train}: open doors after ${atMs} ms`).toBe(true);
  expect(game.sign(), `${train}: the sign at the end`).toContain(STOPS[train].at(-1));
}

function pressEverything(game: Game): void {
  const { width, height } = game.window();
  game.hold('left', 100);
  game.hold('right', 300);
  game.hold('up', 100);
  tapHand(game, 'trainDoor');
  const doors = handPlace('trainDoor', width, height);
  game.tap({ x: doors.x, y: doors.y - 80 * scaleOf({ width, height }) });
  game.run(100);
}

// how many times as fast as the real time the game clock runs
function clockSpeed(game: Game): number {
  const before = game.clock.dayMs();
  game.run(MEASURED_MS);
  return (game.clock.dayMs() - before) / MEASURED_MS;
}

// people and seats beside the doors, under the place of the clock and in the window
function expectSeatsBesideDoors(game: Game, label: string): void {
  const { width, height } = game.window();
  const scale = scaleOf({ width, height });
  const strip = clockStripHeight(width, height);
  const doors = { left: (width - TRAIN_DOORS_WIDTH * scale) / 2, right: (width + TRAIN_DOORS_WIDTH * scale) / 2 };
  const benches = boxOf(only(game, TRAIN_BENCHES, label));
  expect(benches.top, `${label}: the benches under the clock`).toBeGreaterThanOrEqual(strip - TOLERANCE);

  const seats = TRAIN_SEATS.map((seat) => seatOf(game, seat));
  seats.forEach(({ left, top, width: seatWidth, height: seatHeight }, index) => {
    const seat = `${label}: ${TRAIN_SEATS[index]}`;
    const right = left + seatWidth;
    expect(seatWidth, `${seat} is as wide as a person`).toBeGreaterThan(100 * scale);
    expect(left, `${seat} in the window`).toBeGreaterThanOrEqual(-TOLERANCE);
    expect(right, `${seat} in the window`).toBeLessThanOrEqual(width + TOLERANCE);
    expect(left, `${seat} right of the one before`).toBeGreaterThanOrEqual((seats[index - 1]?.left ?? -width) + seatWidth - TOLERANCE);
    if (index < 2) {
      expect(right, `${seat} left of the doors`).toBeLessThanOrEqual(doors.left + TOLERANCE);
    } else {
      expect(left, `${seat} right of the doors`).toBeGreaterThanOrEqual(doors.right - TOLERANCE);
    }
    expect(top + seatHeight, `${seat} stands on the floor`).toBeGreaterThan((height * FLOOR_TOP) / ROOM_HEIGHT);
    expect(top + seatHeight, `${seat} in the window`).toBeLessThanOrEqual(height);
    expect(left, `${seat} on the benches`).toBeGreaterThanOrEqual(benches.left - TOLERANCE);
    expect(right, `${seat} on the benches`).toBeLessThanOrEqual(benches.left + benches.width + TOLERANCE);
  });

  expectPassengers(game, label);
  for (const person of passengersOf(game)) {
    const { left, top, width: personWidth, height: personHeight } = boxOf(person);
    const right = left + personWidth;
    expect(top, `${label}: ${person.key} under the clock`).toBeGreaterThanOrEqual(strip - TOLERANCE);
    expect(left, `${label}: ${person.key} in the window`).toBeGreaterThanOrEqual(-TOLERANCE);
    expect(right, `${label}: ${person.key} in the window`).toBeLessThanOrEqual(width + TOLERANCE);
    expect(right <= doors.left + TOLERANCE || left >= doors.right - TOLERANCE, `${label}: ${person.key} beside the doors`).toBe(true);
    expect(top + personHeight, `${label}: ${person.key} down to the floor`).toBeGreaterThan((height * FLOOR_TOP) / ROOM_HEIGHT);
    expect(top + personHeight, `${label}: ${person.key} in the window`).toBeLessThanOrEqual(height);
  }
}

// the same people on each run of a test
beforeEach(() => {
  let state = 130;
  vi.spyOn(Math, 'random').mockImplementation(() => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return (state >>> 8) / 2 ** 24;
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('the people in a train', () => {
  it('sit on two or three of the four seats after every boarding of each train, on other seats each time (TECH-130 AC1)', () => {
    for (const train of TRAINS) {
      const game = openGame({ room: FROM[train], kimonoOn: true });
      walkToDoors(game);
      for (let ms = 0; !isHandShown(game, 'trainDoor') && ms < LONG_RIDE_MS; ms += 1_000) {
        game.run(1_000);
      }
      tapHand(game, 'trainDoor');
      game.run(DOOR_TIME_MS);
      expect(game.room(), 'the place behind the train doors').toBe(train);
      expectPassengers(game, `${train} from the platform`);

      const boardings = Array.from({ length: MANY_BOARDINGS }, (_, index) => {
        const next = board(train);
        expectPassengers(next, `${train}, boarding ${index}`);
        return takenSeats(next);
      });
      for (const seat of TRAIN_SEATS) {
        const taken = boardings.filter((seats) => seats.includes(seat)).length;
        expect(taken, `${train}: boardings with ${seat} taken`).toBeGreaterThan(0);
        expect(taken, `${train}: boardings with ${seat} taken`).toBeLessThan(MANY_BOARDINGS);
      }
    }
  });

  it('are two or three different ones also for the smallest and the largest random numbers (TECH-130 AC1)', () => {
    for (const random of [0, 0.5, 1 - Number.EPSILON]) {
      const seated = boardPassengers(() => random);

      expect([2, 3], `random ${random}: taken seats`).toContain(seated.size);
      expect(new Set([...seated.values()].map(({ key }) => key)).size, `random ${random}: different people`).toBe(seated.size);
      expect(TRAIN_SEATS, `random ${random}: seats`).toEqual(expect.arrayContaining([...seated.keys()]));
    }
  });
});

describe('the seats of a train', () => {
  it('stand beside the doors with the people on them, and nothing is under the clock (TECH-130 AC2)', () => {
    for (const train of TRAINS) {
      expectSeatsBesideDoors(board(train), train);
    }
  });

  it('stay beside the doors with the same people in every window shape, also after each of several resizes (TECH-130 AC2)', () => {
    for (const train of TRAINS) {
      const game = board(train, { width: 0, height: 0 });
      let seated: readonly (readonly [string, TrainSeat | undefined])[] | undefined;
      for (const size of [...OTHER_WINDOWS, IPAD_LANDSCAPE]) {
        const label = `${train} in ${size.width}x${size.height}`;
        game.resize(size);
        expectSeatsBesideDoors(game, label);
        const seats = takenSeats(game);
        const now = passengersOf(game).map(({ key }, index) => [key, seats[index]] as const);
        seated ??= now;
        expect(now, `${label}: the same people on the same seats`).toEqual(seated);
      }
    }
  });
});

describe('a free seat', () => {
  it('shows the hand on it to a character that comes up, and a tap seats it there in its kimono with the mug on its lap (TECH-130 AC3)', () => {
    for (const train of TRAINS) {
      for (const seat of TRAIN_SEATS) {
        const game = boardWith(seat, 'free', train, IPAD_LANDSCAPE, 'mug');
        const { width, height } = game.window();
        const hand = handPlace(seat, width, height);
        const box = seatOf(game, seat);
        expect(isOver(box, hand.x), `${labelOf(game, seat)}: the hand on the seat`).toBe(true);
        expect(hand.y, `${labelOf(game, seat)}: the hand on the seat`).toBeGreaterThan(box.top);
        expect(hand.y, `${labelOf(game, seat)}: the hand on the seat`).toBeLessThan(box.top + box.height);

        sitOn(game, seat);

        expectSeated(game, seat);
        expectOnLap(game, MUG, labelOf(game, seat));
      }
    }
  });

  it('seats the character also in a very wide, a tall and a small window, and keeps it through a resize (TECH-130 AC3)', () => {
    for (const size of OTHER_WINDOWS) {
      for (const seat of TRAIN_SEATS) {
        const game = boardWith(seat, 'free', 'firstTrain', size);
        sitOn(game, seat);
        expectSeated(game, seat);

        game.resize(IPAD_LANDSCAPE);

        expectSeated(game, seat);
      }
    }
  });

  it('far from the character shows no hand, and a tap on it changes nothing (TECH-130 AC4)', () => {
    for (const [seat, away] of [
      ['seat1', 'right'],
      ['seat4', 'left'],
    ] as const) {
      const game = boardWith(seat, 'free', 'firstTrain');
      game.hold(away, 1_500);
      game.run(FRAME_MS);
      const place = standingAt(game);
      expect(isHandShown(game, seat), `${labelOf(game, seat)}: the hand from afar`).toBe(false);

      tapHand(game, seat);
      const { left, top, width, height } = seatOf(game, seat);
      game.tap({ x: left + width / 2, y: top + height / 2 });
      game.run(DOOR_TIME_MS);

      expectNear(standingAt(game), place, `${labelOf(game, seat)}: the character after the taps`);
      expect(game.pictures(GIRL_SITTING), `${labelOf(game, seat)}: the sitting character`).toEqual([]);
      expect(game.opened(), 'places opened').toEqual([]);
      sitOn(game, seat);
    }
  });
});

describe('a taken seat', () => {
  it('shows no hand to a character in front of it, and a tap there changes nothing (TECH-130 AC4)', () => {
    for (const train of TRAINS) {
      for (const seat of TRAIN_SEATS) {
        const game = boardWith(seat, 'taken', train);
        walkToSeat(game, seat);
        const place = standingAt(game);
        expect(isOver(seatOf(game, seat), place), `${labelOf(game, seat)}: the character in front of it`).toBe(true);
        expect(
          handsOf(game).filter(({ x }) => isOver(seatOf(game, seat), x)),
          `${labelOf(game, seat)}: hands on it`,
        ).toEqual([]);

        tapHand(game, seat);
        const { left, top, width, height } = seatOf(game, seat);
        game.tap({ x: left + width / 2, y: top + height / 2 });
        game.run(FRAME_MS);

        expectNear(standingAt(game), place, `${labelOf(game, seat)}: the character after the taps`);
        expect(game.pictures(GIRL_SITTING), `${labelOf(game, seat)}: the sitting character`).toEqual([]);
        expectPassengers(game, `${labelOf(game, seat)}: after the taps`);
      }
    }
  });
});

describe('a character on a seat of a train', () => {
  it('stands up where it stood on the next tap, sits down again, and gets off at the last station (TECH-130 AC5)', () => {
    chooseRussian();
    for (const train of TRAINS) {
      const { game, seat, place } = boardAndWalkToSeat(train);
      for (let time = 0; time < 2; time += 1) {
        sitOn(game, seat);
        getUpFrom(game, seat);
        expectNear(standingAt(game), place, `${labelOf(game, seat)}: where it stood`);
      }

      sitOn(game, seat);
      rideToTheEnd(game, train);
      getUpFrom(game, seat);
      walkToDoors(game);
      expect(isHandShown(game, 'trainDoor'), `${train}: the hand on the doors at the end`).toBe(true);
      tapHand(game, 'trainDoor');
      game.run(DOOR_TIME_MS);

      expect(game.room(), `behind the doors of ${train}`).toBe(LAST_STATION[train]);
    }
  });

  it('does nothing on the buttons and the doors and shows only the hand of its seat, on the way and at the last station (TECH-130 AC5)', () => {
    chooseRussian();
    for (const train of TRAINS) {
      const { game, seat, place } = boardAndWalkToSeat(train);
      sitOn(game, seat);
      const seated = boxOf(only(game, GIRL_SITTING, train));
      const expectNothingChanged = (label: string): void => {
        expect(boxOf(only(game, GIRL_SITTING, label)), `${label}: the sitting character`).toEqual(seated);
        expect(handsOf(game), `${label}: hands`).toHaveLength(1);
        expect(isHandShown(game, seat), `${label}: the hand of the seat`).toBe(true);
        expect(game.opened(), `${label}: places opened`).toEqual([]);
      };
      expect(hasOpenDoors(game), `${train}: open doors on the way`).toBe(false);
      pressEverything(game);
      expectNothingChanged(`${train} on the way`);

      rideToTheEnd(game, train);
      pressEverything(game);
      game.run(DOOR_TIME_MS);
      expectNothingChanged(`${train} at the last station`);
      getUpFrom(game, seat);
      expectNear(standingAt(game), place, `${train}: where it stood`);
    }
  });
});

describe('the game clock', () => {
  it('runs four times as fast while the character sits in a train, and as before after it gets up (TECH-130 AC6)', () => {
    for (const train of TRAINS) {
      const { game, seat } = boardAndWalkToSeat(train);
      const usual = clockSpeed(game);

      sitOn(game, seat);
      expect(clockSpeed(game) / usual, `${train}: on the seat`).toBeCloseTo(SEATED_PACE, 1);
      getUpFrom(game, seat);

      expect(clockSpeed(game) / usual, `${train}: after it gets up`).toBeCloseTo(1, 1);
    }
  });

  it('runs as before after the settings button on a seat, and on the sofa at home (TECH-130 AC6)', () => {
    for (const train of TRAINS) {
      const usual = clockSpeed(board(train));
      const { game, seat } = boardAndWalkToSeat(train);
      sitOn(game, seat);
      expect(clockSpeed(game) / usual, `${train}: on the seat`).toBeCloseTo(SEATED_PACE, 1);

      const { width, height } = game.window();
      const people = passengersOf(game).map(({ key, x, y }) => ({ key, x, y }));
      game.tap(buttonLayout(width, height).settings);
      game.run(FRAME_MS);
      expect(game.starts, `${train}: HUD and settings opened`).toEqual(['school-goal', CHARACTER_SETUP_KEY]);
      expect(clockSpeed(game) / usual, `${train}: paused in settings`).toBeCloseTo(0, 1);
      game.wake();
      expect(clockSpeed(game) / usual, `${train}: same seat speed on return`).toBeCloseTo(SEATED_PACE, 1);
      expectSeated(game, seat);
      expect(passengersOf(game).map(({ key, x, y }) => ({ key, x, y })), 'same passengers in the same seats').toEqual(people);

      game.reopen({ room: 'hall', from: 'kitchen' });
      game.run(FRAME_MS);
      walkTo(game, handPlace('sofa', width, height).x);
      tapHand(game, 'sofa');
      game.run(FRAME_MS);
      expect(game.pictures(GIRL_SITTING), 'the character on the sofa').toHaveLength(1);
      expect(clockSpeed(game) / usual, 'on the sofa').toBeCloseTo(1, 1);
    }
  });
});

describe('a ride on a seat', () => {
  it('takes a quarter of the real time, with every station on the sign in order and open doors at the last one (TECH-130 AC7)', () => {
    chooseRussian();
    for (const train of TRAINS) {
      const usualMs = usualRideMs(train);
      const { game, seat } = boardAndWalkToSeat(train);
      sitOn(game, seat);
      const satDownMs = game.passedMs();

      expectArrival(game, train, { atMs: satDownMs + (usualMs - satDownMs) / SEATED_PACE, toleranceMs: RIDE_TOLERANCE_MS / SEATED_PACE });
      game.run(LONG_RIDE_MS / 10, RIDE_FRAME_MS);
      expect(hasOpenDoors(game), `${train}: the doors while the train waits`).toBe(true);
    }
  });

  it('goes on at the usual speed after the character gets up on the way (TECH-130 AC7)', () => {
    chooseRussian();
    for (const train of TRAINS) {
      const usualMs = usualRideMs(train);
      const { game, seat } = boardAndWalkToSeat(train);
      sitOn(game, seat);
      const satMs = 500;
      game.run(satMs);
      getUpFrom(game, seat);

      expectArrival(game, train, { atMs: usualMs - (SEATED_PACE - 1) * satMs, toleranceMs: RIDE_TOLERANCE_MS });
    }
  });
});

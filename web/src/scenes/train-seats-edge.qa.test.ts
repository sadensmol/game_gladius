import { afterEach, describe, expect, it, vi } from 'vitest';

import { BOY_GI_SITTING, BOY_SITTING, GIRL_GI_SITTING, GIRL_SITTING } from '../assets';
import type { Character, Gender } from '../character';
import type { TrainSeat } from './train-seats';
import { buttonLayout, handPlace, TrainingScene } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const FRAME_MS = 10;
const FINGER = { id: 1, pointerId: 11 };
// in pixels
const TOLERANCE = 0.5;
const STEP_MS = 50;
// longer than a walk from the doors to the edge of these windows
const WALK_STEPS = 60;
// enough for a seat to be free
const MANY_BOARDINGS = 40;

type WindowSize = { readonly width: number; readonly height: number };
type Point = { readonly x: number; readonly y: number };
type Picture = { readonly key: string; readonly url: string };
type Span = { readonly left: number; readonly right: number };
type Handler = (...args: unknown[]) => void;

type Shown = {
  readonly kind: 'image' | 'circle' | 'other';
  key: string;
  x: number;
  y: number;
  displayWidth: number;
  originX: number;
  visible: boolean;
  interactive: boolean;
  readonly listeners: { readonly event: string; readonly handler: Handler; readonly context: unknown }[];
};

type Game = {
  readonly window: () => WindowSize;
  readonly pictures: (picture: Picture) => readonly Shown[];
  readonly buttonAt: (place: Point) => Shown | undefined;
  readonly press: (button: Shown | undefined, ms: number) => void;
  readonly resize: (size: WindowSize) => void;
};

const IPAD_4_TO_3: readonly WindowSize[] = [
  { width: 1024, height: 768 },
  { width: 1366, height: 1024 },
];
const PORTRAIT: readonly WindowSize[] = [
  { width: 768, height: 1024 },
  { width: 820, height: 1180 },
  { width: 390, height: 844 },
];
const IPAD_LANDSCAPE: WindowSize = { width: 1180, height: 820 };

const GENDERS: readonly Gender[] = ['girl', 'boy'];
const OUTER_SEATS = [
  { seat: 'seat1', way: 'left' },
  { seat: 'seat4', way: 'right' },
] as const;

// the character in its kimono
const SITTING: Readonly<Record<Gender, readonly Picture[]>> = {
  girl: [GIRL_SITTING, GIRL_GI_SITTING],
  boy: [BOY_SITTING, BOY_GI_SITTING],
};

const IMAGE_SVG_URLS: Record<string, string> = import.meta.glob('../assets/images/*.svg', { query: '?url', import: 'default', eager: true });
const IMAGE_SVG_TEXTS: Record<string, string> = import.meta.glob('../assets/images/*.svg', { query: '?raw', import: 'default', eager: true });

function grownUp(gender: Gender): Character {
  return { gender, name: 'Nika', age: 30, belt: 'white', floor: 3, kimono: 'white', pet: 'none' };
}

function numberIn(tag: string, name: string): number {
  return Number(new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? 0);
}

// the x of the shapes of one element, without its outline
function elementXs(tag: string): readonly number[] {
  if (tag.startsWith('<path')) {
    const way = /\sd="([^"]*)"/.exec(tag)?.[1] ?? '';
    // absolute points only, so each second number is a y
    expect(way, 'a path of plain points').toMatch(/^[MLQCZ\d\s.,-]+$/);
    return (way.match(/-?\d+(\.\d+)?/g) ?? []).map(Number).filter((_, index) => index % 2 === 0);
  }
  if (tag.startsWith('<rect')) {
    const x = numberIn(tag, 'x');
    return [x, x + numberIn(tag, 'width')];
  }
  const radius = numberIn(tag, tag.startsWith('<circle') ? 'r' : 'rx');
  return [numberIn(tag, 'cx') - radius, numberIn(tag, 'cx') + radius];
}

// where the drawing starts and ends, as shares of the width of its picture
function drawnSpan({ key, url }: Picture): Span {
  const path = Object.keys(IMAGE_SVG_URLS).find((candidate) => IMAGE_SVG_URLS[candidate] === url);
  const svg = IMAGE_SVG_TEXTS[path ?? ''] ?? expect.fail(`no drawing ${key}`);
  const [, viewX = 0, viewWidth = 1] = (/\sviewBox="(\S+) \S+ (\S+) \S+"/.exec(svg) ?? []).map(Number);
  const xs = (svg.match(/<(path|rect|circle|ellipse)\b[^>]*>/g) ?? []).flatMap((tag) => {
    const outline = numberIn(tag, 'stroke-width') / 2;
    return elementXs(tag).flatMap((x) => [x - outline, x + outline]);
  });
  return { left: (Math.min(...xs) - viewX) / viewWidth, right: (Math.max(...xs) - viewX) / viewWidth };
}

// any method this test does not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

// the first train as Phaser runs it
function boardTrain(character: Character, size: WindowSize): Game {
  const scene = new TrainingScene();
  const urls = new Map<string, string>();
  const objects: Shown[] = [];
  const resizeListeners: Handler[] = [];

  const draw = (kind: Shown['kind'], own: Partial<Shown> = {}): object => {
    const shown: Shown = { kind, key: '', x: 0, y: 0, displayWidth: 1, originX: 0.5, visible: true, interactive: false, listeners: [], ...own };
    const set = (changes: Partial<Shown>): object => Object.assign(shown, changes) && self;
    const self: object = withFallback(
      Object.assign(shown, {
        setOrigin: (originX = 0.5) => set({ originX }),
        setPosition: (x = 0, y = x) => set({ x, y }),
        setDisplaySize: (displayWidth: number) => set({ displayWidth }),
        setVisible: (visible: boolean) => set({ visible }),
        setInteractive: () => set({ interactive: true }),
        setTexture: (key: string) => set({ key }),
        destroy: () => set({ visible: false }),
        on: (event: string, handler: Handler, context?: unknown) => shown.listeners.push({ event, handler, context }) && self,
      }),
    );
    objects.push(shown);
    return self;
  };
  const scale = withFallback({
    ...size,
    on: (event: string, handler: Handler) => {
      if (event === 'resize') {
        resizeListeners.push(handler);
      }
    },
  });
  Object.assign(scene, {
    scale,
    events: withFallback({}),
    add: withFallback({
      image: (x: number, y: number, key: string) => draw('image', { x, y, key }),
      circle: () => draw('circle'),
      triangle: () => draw('other'),
      graphics: () => draw('other'),
      text: () => Object.assign(draw('other'), { width: 1, height: 1 }),
    }),
    load: withFallback({ svg: (key: string, url: string) => urls.set(key, urls.get(key) ?? url) }),
    input: withFallback({}),
    scene: withFallback({}),
    registry: { get: (key: string) => (key === 'character' ? character : undefined), has: (key: string) => key === 'character' },
  });
  scene.preload();
  scene.create({ room: 'firstTrain', from: 'varketili', kimonoOn: true });

  const fire = (target: Shown | undefined, name: string): void => {
    for (const { handler, context } of target?.listeners.filter(({ event }) => event === name) ?? []) {
      handler.call(context, FINGER, 0, 0, { stopPropagation: () => undefined });
    }
  };
  return {
    window: () => ({ width: scale.width, height: scale.height }),
    pictures: ({ url }) => objects.filter(({ kind, key, visible }) => kind === 'image' && visible && urls.get(key) === url),
    buttonAt: ({ x, y }) =>
      objects.find((shown) => shown.kind === 'circle' && shown.visible && shown.interactive && Math.hypot(shown.x - x, shown.y - y) <= TOLERANCE),
    press: (button, ms) => {
      fire(button, 'pointerdown');
      for (let passed = 0; passed < ms; passed += FRAME_MS) {
        scene.update(passed, FRAME_MS);
      }
      fire(button, 'pointerup');
    },
    resize: (newSize) => {
      Object.assign(scale, newSize);
      for (const handler of resizeListeners) {
        handler({ ...newSize });
      }
    },
  };
}

function handOn(game: Game, seat: TrainSeat): Shown | undefined {
  const { width, height } = game.window();
  return game.buttonAt(handPlace(seat, width, height));
}

// boards until this seat is free
function sitOn({ seat, way }: (typeof OUTER_SEATS)[number], gender: Gender, size: WindowSize): Game {
  for (let boarding = 0; boarding < MANY_BOARDINGS; boarding += 1) {
    const game = boardTrain(grownUp(gender), size);
    const arrow = game.buttonAt(buttonLayout(size.width, size.height)[way]);
    for (let step = 0; step < WALK_STEPS && handOn(game, seat) === undefined; step += 1) {
      game.press(arrow, STEP_MS);
    }
    const hand = handOn(game, seat);
    if (hand !== undefined) {
      game.press(hand, FRAME_MS);
      return game;
    }
  }
  return expect.fail(`${seat} in ${size.width}x${size.height}: never a hand on it`);
}

function expectWhole(game: Game, seat: TrainSeat, gender: Gender): void {
  const { width, height } = game.window();
  for (const picture of SITTING[gender]) {
    const label = `${gender} on ${seat} in ${width}x${height}: ${picture.key}`;
    const [shown, ...others] = game.pictures(picture);
    expect(others, `${label}: more of it`).toEqual([]);
    const { x, originX, displayWidth } = shown ?? expect.fail(`${label}: not shown`);
    const span = drawnSpan(picture);
    const frameLeft = x - originX * displayWidth;
    expect(frameLeft + span.left * displayWidth, `${label}: its left edge in the window`).toBeGreaterThanOrEqual(-TOLERANCE);
    expect(frameLeft + span.right * displayWidth, `${label}: its right edge in the window`).toBeLessThanOrEqual(width + TOLERANCE);
  }
}

// the same people on each run of a test
function seedRandom(): void {
  let state = 130;
  vi.spyOn(Math, 'random').mockImplementation(() => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return (state >>> 8) / 2 ** 24;
  });
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe('a grown-up on an outer seat of a train', () => {
  it('is whole in the window of an iPad, 4:3 (TECH-130 fix-edge)', () => {
    seedRandom();
    for (const size of IPAD_4_TO_3) {
      for (const gender of GENDERS) {
        for (const outer of OUTER_SEATS) {
          expectWhole(sitOn(outer, gender, size), outer.seat, gender);
        }
      }
    }
  });

  it('is whole in a portrait window (TECH-130 fix-edge)', () => {
    seedRandom();
    for (const size of PORTRAIT) {
      for (const gender of GENDERS) {
        for (const outer of OUTER_SEATS) {
          expectWhole(sitOn(outer, gender, size), outer.seat, gender);
        }
      }
    }
  });

  it('is whole after the iPad turns on its side and back (TECH-130 fix-edge)', () => {
    seedRandom();
    for (const gender of GENDERS) {
      for (const outer of OUTER_SEATS) {
        const game = sitOn(outer, gender, IPAD_LANDSCAPE);
        expectWhole(game, outer.seat, gender);
        for (const size of [...PORTRAIT, IPAD_LANDSCAPE]) {
          game.resize(size);
          expectWhole(game, outer.seat, gender);
        }
      }
    }
  });
});

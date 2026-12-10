import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BOY, GIRL } from '../assets';
import type { Gender } from '../character';
import { CharacterSetupScene } from './character-setup';

vi.mock('phaser', () => ({
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class {},
}));

// at the size of the design column the screen is drawn at scale 1, so a tap lands at the column point it names
const WINDOW = { width: 720, height: 1280 };
const AGE_LINE_LEFT = 410;
const AGE_LINE_WIDTH = 270;
const AGE_LINE_Y = 400;
const AGE_MIN = 3;
const AGE_MAX = 50;
const HOME_Y = 150;
const TODDLER_AGE = 4;
const ADULT_AGE = 20;
const OLDEST_AGE = 50;

type Handler = (...args: unknown[]) => void;
type Shown = { x: number; y: number; width: number; height: number; texture: string; interactive: boolean; listeners: { event: string; handler: Handler }[] };
type TweenConfig = { readonly targets: unknown; readonly y?: unknown; readonly yoyo?: boolean };

// any method this test does not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

function openScreen() {
  const shown: Shown[] = [];
  const hops: TweenConfig[] = [];
  const draw = (x: number, y: number, width = 0, height = 0, texture = ''): object => {
    const item: Shown = { x, y, width, height, texture, interactive: false, listeners: [] };
    shown.push(item);
    const self: object = withFallback(
      Object.assign(item, {
        setInteractive: () => Object.assign(item, { interactive: true }) && self,
        setPosition: (newX: number, newY = newX) => Object.assign(item, { x: newX, y: newY }) && self,
        setY: (newY: number) => Object.assign(item, { y: newY }) && self,
        on: (event: string, handler: Handler) => item.listeners.push({ event, handler }) && self,
      }),
    );
    return self;
  };
  const scene = new CharacterSetupScene();
  Object.assign(scene, {
    add: {
      container: () => withFallback({}),
      rectangle: (x: number, y: number, width: number, height: number) => draw(x, y, width, height),
      circle: (x: number, y: number) => draw(x, y),
      image: (x: number, y: number, texture: string) => draw(x, y, 0, 0, texture),
      text: (x: number, y: number) => draw(x, y),
      dom: () => withFallback({}),
    },
    load: withFallback({}),
    scale: withFallback({ ...WINDOW }),
    events: withFallback({}),
    input: withFallback({}),
    tweens: withFallback({ add: (config: TweenConfig) => hops.push(config) }),
    registry: withFallback({}),
    scene: withFallback({}),
  });
  scene.preload();
  scene.create();

  const fireAt = (x: number, y: number, event: string): void => {
    const top = shown.filter((s) => s.interactive && Math.abs(x - s.x) <= s.width / 2 && Math.abs(y - s.y) <= s.height / 2).at(-1);
    expect(top, `something answers a tap at (${x}, ${y})`).toBeDefined();
    for (const { event: own, handler } of top?.listeners ?? []) {
      if (own === event) {
        handler({ isDown: true }, x - (top?.x ?? 0) + (top?.width ?? 0) / 2);
      }
    }
  };

  return {
    choose: (gender: Gender): void => {
      const person = shown.find(({ texture }) => texture === (gender === 'girl' ? GIRL : BOY).key);
      fireAt(person?.x ?? Number.NaN, person?.y ?? Number.NaN, 'pointerdown');
    },
    dragAge: (age: number): void => fireAt(AGE_LINE_LEFT + ((age - AGE_MIN) / (AGE_MAX - AGE_MIN)) * AGE_LINE_WIDTH, AGE_LINE_Y, 'pointermove'),
    hops,
    // pictures of the hopping person are at the top of their running hop
    lift: (): void => {
      const hop = hops.at(-1);
      for (const target of Array.isArray(hop?.targets) ? hop.targets : []) {
        target.y = Number(hop?.y);
      }
    },
    // where the pictures of the last hop start, and so land
    homes: (): number[] => {
      const targets = hops.at(-1)?.targets;
      return Array.isArray(targets) ? targets.map(({ y }) => y) : [];
    },
  };
}

function hopHeight(hop: TweenConfig | undefined): number {
  return HOME_Y - Number(hop?.y);
}

// the hop into the age group of this age
function hopOf(gender: Gender, age: number): number {
  const screen = openScreen();
  screen.choose(gender);
  screen.dragAge(age);
  expect(screen.hops, `one hop of a ${gender} of ${age}`).toHaveLength(1);
  return hopHeight(screen.hops[0]);
}

describe('CharacterSetupScene the height of the hop', () => {
  beforeEach(() => {
    vi.stubGlobal('document', { createElement: () => ({ style: {}, addEventListener: () => undefined, blur: () => undefined }) });
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('is the highest for a grown-up, lower for a child and the lowest at 50, and higher for a boy than for a girl (AC7)', () => {
    for (const gender of ['girl', 'boy'] as const) {
      expect(hopOf(gender, OLDEST_AGE), `a ${gender} of 50 hops`).toBeGreaterThan(0);
      expect(hopOf(gender, TODDLER_AGE), `a ${gender} of 4 against 50`).toBeGreaterThan(hopOf(gender, OLDEST_AGE));
      expect(hopOf(gender, ADULT_AGE), `a ${gender} of 20 against 4`).toBeGreaterThan(hopOf(gender, TODDLER_AGE));
    }
    for (const age of [TODDLER_AGE, ADULT_AGE, OLDEST_AGE]) {
      expect(hopOf('boy', age), `a boy of ${age} against a girl`).toBeGreaterThan(hopOf('girl', age));
    }
  });

  it('follows the new age when the age moves again during a hop, and starts again from the ground (AC7)', () => {
    const screen = openScreen();
    screen.choose('boy');
    screen.dragAge(ADULT_AGE);
    const young = screen.hops.at(-1);
    screen.lift();

    screen.dragAge(OLDEST_AGE);
    const old = screen.hops.at(-1);

    expect(screen.hops, 'hops').toHaveLength(2);
    expect(hopHeight(old) / hopHeight(young), 'the hop at 50 is a quarter of the one at 20').toBeCloseTo(0.25, 1);
    expect(old?.yoyo, 'it comes down again').toBe(true);
    expect([...new Set(screen.homes())], 'every picture starts on the ground').toEqual([HOME_Y]);
  });
});

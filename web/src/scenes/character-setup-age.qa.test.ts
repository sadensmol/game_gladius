import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BOY, GIRL } from '../assets';
import { CharacterSetupScene } from './character-setup';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class {
    constructor(_config: unknown) {}
  },
}));

// at the size of the design column the screen is drawn at scale 1, so a tap lands at the column point it names
const WINDOW_WIDTH = 720;
const WINDOW_HEIGHT = 1280;
const STORAGE_KEY = 'gladius.character';
const AGE_LINE_LEFT = 410;
const AGE_LINE_WIDTH = 270;
const AGE_LINE_Y = 400;
const AGE_MIN = 3;
const AGE_MAX = 50;
// the person boxes of row 1 stand at x 190 and x 530, at y 150
const ROW_MIDDLE_X = 360;
const PERSON_HALF_SIZE = 125;
const HOME_Y = 150;

type Handler = (...args: unknown[]) => unknown;
type Person = 'girl' | 'boy';
type Shown = {
  kind: string;
  x: number;
  y: number;
  width: number;
  height: number;
  texture?: string;
  visible: boolean;
  interactive: boolean;
  handlers: { event: string; fn: Handler }[];
};
type TweenConfig = { targets: unknown; y?: unknown; yoyo?: boolean; onComplete?: () => void };
type Hop = { config: TweenConfig; items: Shown[]; from?: number[] };
type FakeScreen = {
  tapImage: (texture: string) => void;
  tapAge: (age: number) => void;
  dragAge: (age: number) => void;
  // every shown picture of the person: the body and its layers
  pictures: (person: Person) => Shown[];
  // every hop the screen started since it opened
  hops: Hop[];
  // plays the running hops up to their highest point
  toTop: () => void;
  // plays the running hops to their end
  toEnd: () => void;
};

class DeviceStorage {
  readonly items = new Map<string, string>();

  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.items.set(key, String(value));
  }
}

function inputElement(): Record<string, unknown> {
  return { value: '', style: { cssText: '' }, addEventListener: () => undefined, blur: () => undefined };
}

function openScreen(): FakeScreen {
  const shown: Shown[] = [];
  const shownItems = new Map<unknown, Shown>();
  const hops: Hop[] = [];
  let running: Hop[] = [];

  const track = (kind: string, init: Partial<Shown>): Record<string, unknown> => {
    const item: Shown = { kind, x: 0, y: 0, width: 0, height: 0, visible: true, interactive: false, handlers: [], ...init };
    shown.push(item);
    const self: Record<string, unknown> = new Proxy(
      {},
      {
        get: (_target, property) => {
          switch (property) {
            case 'x':
            case 'y':
            case 'width':
            case 'height':
            case 'visible':
              return item[property];
            case 'setInteractive':
              return () => {
                item.interactive = true;
                return self;
              };
            case 'on':
              return (event: string, fn: Handler) => {
                item.handlers.push({ event, fn });
                return self;
              };
            case 'setVisible':
              return (visible: boolean) => {
                item.visible = visible;
                return self;
              };
            case 'setY':
              return (y: number) => {
                item.y = y;
                return self;
              };
            case 'setPosition':
              return (x: number, y?: number) => {
                item.x = x;
                item.y = y ?? x;
                return self;
              };
            default:
              return () => self;
          }
        },
        set: (_target, property, value) => {
          if ((property === 'x' || property === 'y') && typeof value === 'number') {
            item[property] = value;
          }
          return true;
        },
      },
    );
    shownItems.set(self, item);
    return self;
  };

  const itemsOf = (targets: unknown): Shown[] =>
    (Array.isArray(targets) ? targets : [targets]).flatMap((target) => {
      const item = shownItems.get(target);
      return item === undefined ? [] : [item];
    });
  const container = { add: () => container, setPosition: () => container, setScale: () => container };
  const dom = { setVisible: () => dom, setPosition: () => dom, setScale: () => dom };
  const evented = { on: () => undefined, once: () => undefined, off: () => undefined };
  const scene = new CharacterSetupScene();
  Object.assign(scene, {
    add: {
      container: () => container,
      rectangle: (x: number, y: number, width: number, height: number) => track('rectangle', { x, y, width, height }),
      circle: (x: number, y: number) => track('circle', { x, y }),
      image: (x: number, y: number, texture: string) => track('image', { x, y, texture }),
      text: (x: number, y: number) => track('text', { x, y }),
      dom: () => dom,
    },
    load: { svg: () => undefined, image: () => undefined },
    scale: { width: WINDOW_WIDTH, height: WINDOW_HEIGHT, ...evented },
    events: evented,
    input: evented,
    tweens: {
      add: (config: TweenConfig) => {
        const hop: Hop = { config, items: itemsOf(config.targets) };
        hops.push(hop);
        running.push(hop);
        return {};
      },
      killTweensOf: (targets: unknown) => {
        const stopped = itemsOf(targets);
        running = running.filter((hop) => !hop.items.some((item) => stopped.includes(item)));
      },
    },
    registry: { set: () => undefined, get: () => undefined },
    scene: { start: () => undefined },
  });
  scene.preload();
  scene.create();

  const fireAt = (x: number, y: number, event: string): void => {
    const top = shown
      .filter((s) => s.interactive && s.visible && Math.abs(x - s.x) <= s.width / 2 && Math.abs(y - s.y) <= s.height / 2)
      .at(-1);
    expect(top, `something answers a tap at (${x}, ${y})`).toBeDefined();
    for (const handler of top?.handlers.filter((h) => h.event === event) ?? []) {
      handler.fn({ isDown: true }, x - (top?.x ?? 0) + (top?.width ?? 0) / 2, y - (top?.y ?? 0) + (top?.height ?? 0) / 2);
    }
  };
  const ageX = (age: number): number => AGE_LINE_LEFT + ((age - AGE_MIN) / (AGE_MAX - AGE_MIN)) * AGE_LINE_WIDTH;
  // as in Phaser, a tween takes its start values when it starts to play, not when it is added
  const start = (hop: Hop): number[] => (hop.from ??= hop.items.map((item) => item.y));
  const toTop = (): void => {
    for (const hop of running) {
      start(hop);
      for (const item of hop.items) {
        item.y = Number(hop.config.y);
      }
    }
  };

  return {
    tapImage: (texture) => {
      const target = shown.find((s) => s.kind === 'image' && s.texture === texture);
      if (target === undefined) {
        throw new Error(`the screen does not show ${texture}`);
      }
      fireAt(target.x, target.y, 'pointerdown');
    },
    tapAge: (age) => fireAt(ageX(age), AGE_LINE_Y, 'pointerdown'),
    dragAge: (age) => fireAt(ageX(age), AGE_LINE_Y, 'pointermove'),
    pictures: (person) =>
      shown.filter(
        (s) =>
          s.kind === 'image' &&
          s.visible &&
          Math.abs(s.y - HOME_Y) <= PERSON_HALF_SIZE &&
          (person === 'girl' ? s.x < ROW_MIDDLE_X : s.x > ROW_MIDDLE_X),
      ),
    hops,
    toTop,
    toEnd: () => {
      for (const hop of running) {
        const from = start(hop);
        for (const [i, item] of hop.items.entries()) {
          item.y = hop.config.yoyo === true ? (from[i] ?? Number.NaN) : Number(hop.config.y);
        }
        hop.config.onComplete?.();
      }
      running = [];
    },
  };
}

function expectAtHome(screen: FakeScreen, person: Person): void {
  for (const picture of screen.pictures(person)) {
    expect(picture.y, `the place of ${picture.texture}`).toBe(HOME_Y);
  }
}

describe('CharacterSetupScene the hop into a new age group', () => {
  let storage: DeviceStorage;

  beforeEach(() => {
    storage = new DeviceStorage();
    vi.stubGlobal('document', { createElement: () => inputElement() });
    vi.stubGlobal('localStorage', storage);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('lifts every picture of the chosen girl once and lands her on the same place (AC8)', () => {
    const screen = openScreen();
    screen.tapImage(GIRL.key);

    screen.tapAge(20);

    expect(screen.hops.length, 'hops').toBe(1);
    const girl = screen.pictures('girl');
    expect(girl.length, 'the body and its layers').toBeGreaterThan(1);
    for (const picture of girl) {
      expect(screen.hops[0]?.items.includes(picture), `${picture.texture} hops`).toBe(true);
    }
    screen.toTop();
    for (const picture of girl) {
      expect(picture.y, `${picture.texture} is in the air`).toBeLessThan(HOME_Y);
      expect(picture.y, `${picture.texture} is still in its box`).toBeGreaterThan(HOME_Y - PERSON_HALF_SIZE);
    }
    screen.toEnd();
    expectAtHome(screen, 'girl');
  });

  it('hops at the first age of each new group and never inside a group (AC8)', () => {
    const screen = openScreen();
    screen.tapImage(BOY.key);
    screen.tapAge(6);
    const before = screen.hops.length;

    for (const [age, hops] of [
      [12, 0],
      [13, 1],
      [17, 1],
      [18, 2],
      [29, 2],
      [30, 3],
      [44, 3],
      [45, 4],
      [50, 4],
      [44, 5],
    ] as const) {
      screen.dragAge(age);
      screen.toEnd();

      expect(screen.hops.length - before, `hops after a drag to ${age}`).toBe(hops);
    }
    expectAtHome(screen, 'boy');
  });

  it('lands on the same place after a fast drag through several groups (AC8)', () => {
    const screen = openScreen();
    screen.tapImage(GIRL.key);

    for (const age of [15, 20, 35, 47]) {
      screen.dragAge(age);
      screen.toTop();
    }
    screen.toEnd();

    expect(screen.hops.length, 'hops').toBe(4);
    expectAtHome(screen, 'girl');
  });

  it('does not hop without a gender, on the choice of a gender or for the other person, but hops on the next new group (AC8)', () => {
    const screen = openScreen();

    screen.tapAge(20);
    screen.tapImage(GIRL.key);
    screen.tapImage(BOY.key);

    expect(screen.hops.length, 'hops before the age moves with a chosen person').toBe(0);

    screen.tapAge(35);

    expect(screen.hops.length, 'hops after it').toBe(1);
    for (const picture of screen.pictures('boy')) {
      expect(screen.hops[0]?.items.includes(picture), `${picture.texture} of the boy hops`).toBe(true);
    }
    for (const picture of screen.pictures('girl')) {
      expect(screen.hops[0]?.items.includes(picture), `${picture.texture} of the girl hops`).toBe(false);
    }
  });

  it('does not hop when the screen opens with saved answers, and compares the first move with the saved age (AC8)', () => {
    storage.setItem(STORAGE_KEY, JSON.stringify({ gender: 'girl', age: 50 }));

    const screen = openScreen();
    screen.tapAge(46);

    expect(screen.hops.length, 'hops at the opening and inside the saved group').toBe(0);

    screen.tapAge(44);

    expect(screen.hops.length, 'hops after the move into another group').toBe(1);
  });
});

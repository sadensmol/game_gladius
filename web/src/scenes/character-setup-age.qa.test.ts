import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BOY, GIRL, PET_CAT } from '../assets';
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
const HOME_X: Readonly<Record<Person, number>> = { girl: 190, boy: 530 };
// a person box is 250 px; its picture fills 85 % of it, so a full-height person is 212.5 px tall and stands on y 150 + 106.25
const FEET_Y = 256.25;
const HEIGHT_AT_3 = 127.5;
const HEIGHT_AT_8 = 155.833;
const HEIGHT_AT_18 = 212.5;
// the 250 ms of a glide at 60 frames a second
const FRAME_MS = 1000 / 60;
const GLIDE_FRAMES = 15;
const HALF_GLIDE = 7;
const PERSONS: readonly Person[] = ['girl', 'boy'];
// the number settings of a tween that are not a property of its target
const TWEEN_SETTINGS: readonly string[] = ['duration', 'delay', 'hold', 'repeat', 'repeatDelay'];

type Handler = (...args: unknown[]) => unknown;
type Person = 'girl' | 'boy';
type Shown = {
  kind: string;
  x: number;
  y: number;
  width: number;
  height: number;
  originY: number;
  texture?: string;
  visible: boolean;
  interactive: boolean;
  handlers: { event: string; fn: Handler }[];
};
type TweenConfig = {
  targets: Record<string, unknown> | Record<string, unknown>[];
  duration: number;
  yoyo?: boolean;
  onActive?: (tween: Tween) => void;
  onUpdate?: () => void;
  onComplete?: () => void;
};
type Tween = { config: TweenConfig; update: (ms: number) => void };
type FakeScreen = {
  tapImage: (texture: string) => void;
  tapAge: (age: number) => void;
  dragAge: (age: number) => void;
  // every shown picture of the person: the body and its layers
  pictures: (person: Person) => Shown[];
  // plays the running tweens for so many frames
  play: (frames: number) => void;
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
  let running: Tween[] = [];

  const track = (kind: string, init: Partial<Shown>): Record<string, unknown> => {
    const item: Shown = { kind, x: 0, y: 0, width: 0, height: 0, originY: 0.5, visible: true, interactive: false, handlers: [], ...init };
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
            case 'setDisplaySize':
              return (width: number, height: number) => {
                item.width = width;
                item.height = height;
                return self;
              };
            case 'setOrigin':
              return (x: number, y?: number) => {
                item.originY = y ?? x;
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
    return self;
  };

  // as in Phaser 4.2.1, the first update of a tween only takes the start values: it moves nothing and reports no update
  const newTween = (config: TweenConfig): Tween => {
    let values: { target: Record<string, unknown>; property: string; from: number; to: number }[] | undefined;
    let elapsed = 0;
    const tween: Tween = {
      config,
      update: (ms) => {
        if (values === undefined) {
          values = [config.targets].flat().flatMap((target) =>
            Object.entries(config).flatMap(([property, to]) =>
              typeof to === 'number' && !TWEEN_SETTINGS.includes(property) ? [{ target, property, from: Number(target[property]), to }] : [],
            ),
          );
          return;
        }
        elapsed += ms;
        const way = elapsed / config.duration;
        const share = config.yoyo === true ? Math.max(0, way <= 1 ? way : 2 - way) : Math.min(way, 1);
        for (const { target, property, from, to } of values) {
          target[property] = share === 1 ? to : from + (to - from) * share;
        }
        config.onUpdate?.();
        if (way >= (config.yoyo === true ? 2 : 1)) {
          running = running.filter((other) => other !== tween);
          config.onComplete?.();
        }
      },
    };
    return tween;
  };
  const play = (frames: number): void => {
    for (let frame = 0; frame < frames; frame++) {
      for (const tween of running) {
        tween.update(FRAME_MS);
      }
    }
  };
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
        const tween = newTween(config);
        config.onActive?.(tween);
        running.push(tween);
      },
      killTweensOf: (targets: unknown) => {
        const stopped = [targets].flat();
        running = running.filter(({ config }) => ![config.targets].flat().some((target) => stopped.includes(target)));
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
    play,
  };
}

// the one height of every shown picture of both persons, who stand on their places with the feet on the line
function heightOfBoth(screen: FakeScreen): number {
  const height = screen.pictures('girl')[0]?.height ?? Number.NaN;
  for (const person of PERSONS) {
    const pictures = screen.pictures(person);
    expect(pictures.length, `the body and the layers of the ${person}`).toBeGreaterThan(1);
    for (const picture of pictures) {
      expect([picture.x, picture.y], `place of ${picture.texture} of the ${person}`).toEqual([HOME_X[person], HOME_Y]);
      expect(picture.height, `height of ${picture.texture} of the ${person}`).toBeCloseTo(height, 2);
      expect(picture.y + (1 - picture.originY) * picture.height, `feet of ${picture.texture} of the ${person}`).toBeCloseTo(FEET_Y, 2);
    }
  }
  return height;
}

describe('CharacterSetupScene the size on a change of age', () => {
  let storage: DeviceStorage;

  beforeEach(() => {
    storage = new DeviceStorage();
    vi.stubGlobal('document', { createElement: () => inputElement() });
    vi.stubGlobal('localStorage', storage);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('glides both persons down from the old size to the new one (TECH-114 bug 1 AC5)', () => {
    const screen = openScreen();

    screen.tapAge(3);

    expect(heightOfBoth(screen), 'right after the tap').toBeCloseTo(HEIGHT_AT_8, 2);
    screen.play(HALF_GLIDE);
    const middle = heightOfBoth(screen);
    expect(middle, 'in the middle').toBeLessThan(HEIGHT_AT_8);
    expect(middle, 'in the middle').toBeGreaterThan(HEIGHT_AT_3);
    screen.play(GLIDE_FRAMES - HALF_GLIDE + 1);
    expect(heightOfBoth(screen), 'at the end').toBeCloseTo(HEIGHT_AT_3, 2);
  });

  it('glides both persons up from the old size to the new one (TECH-114 bug 1 AC5)', () => {
    const screen = openScreen();
    screen.tapImage(BOY.key);

    screen.tapAge(18);

    expect(heightOfBoth(screen), 'right after the tap').toBeCloseTo(HEIGHT_AT_8, 2);
    screen.play(HALF_GLIDE);
    const middle = heightOfBoth(screen);
    expect(middle, 'in the middle').toBeGreaterThan(HEIGHT_AT_8);
    expect(middle, 'in the middle').toBeLessThan(HEIGHT_AT_18);
    screen.play(GLIDE_FRAMES - HALF_GLIDE + 1);
    expect(heightOfBoth(screen), 'at the end').toBeCloseTo(HEIGHT_AT_18, 2);
  });

  it('never lifts the chosen person off the ground on a drag into a new age group (TECH-114 bug 1 AC5)', () => {
    const screen = openScreen();
    screen.tapImage(GIRL.key);

    for (const age of [13, 18, 30, 45, 5]) {
      screen.dragAge(age);
      screen.play(HALF_GLIDE);

      for (const picture of screen.pictures('girl')) {
        expect(picture.y, `place of ${picture.texture} at ${age}`).toBe(HOME_Y);
      }
    }
  });

  it('goes on from the size it shows in a fast drag and ends at the last age (TECH-114 bug 1 AC5)', () => {
    const screen = openScreen();
    let shown = heightOfBoth(screen);
    expect(shown, 'at the opening').toBeCloseTo(HEIGHT_AT_8, 2);

    for (const age of [10, 20, 47, 12, 4, 3]) {
      screen.dragAge(age);
      expect(heightOfBoth(screen), `right after the drag to ${age}`).toBeCloseTo(shown, 2);
      screen.play(3);
      shown = heightOfBoth(screen);
    }
    expect(shown, 'still on the way at the last age').toBeGreaterThan(HEIGHT_AT_3);
    screen.play(GLIDE_FRAMES + 1);

    expect(heightOfBoth(screen), 'at the end').toBeCloseTo(HEIGHT_AT_3, 2);
  });

  it('moves the size on every frame of a drag with a new age on each frame (TECH-114 bug 1 AC5)', () => {
    const screen = openScreen();
    let shown = heightOfBoth(screen);
    expect(shown, 'at the opening').toBeCloseTo(HEIGHT_AT_8, 2);

    for (const age of [9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 3, 18, 3, 18]) {
      screen.dragAge(age);
      screen.play(1);

      const height = heightOfBoth(screen);
      expect(Math.abs(height - shown), `px moved in the frame of the age ${age}`).toBeGreaterThan(0.05);
      shown = height;
    }
    screen.play(GLIDE_FRAMES + 1);

    expect(heightOfBoth(screen), 'at the end').toBeCloseTo(HEIGHT_AT_18, 2);
  });

  it('returns to the first size when the age comes back in the middle of a change (TECH-114 bug 1 AC5)', () => {
    const screen = openScreen();
    screen.dragAge(3);
    screen.play(HALF_GLIDE);

    screen.dragAge(8);
    screen.play(GLIDE_FRAMES + 1);

    expect(heightOfBoth(screen)).toBeCloseTo(HEIGHT_AT_8, 2);
  });

  it('ends a change of age on time when the player gives other answers during it (TECH-114 bug 1 AC5)', () => {
    const screen = openScreen();
    screen.tapAge(3);
    screen.play(HALF_GLIDE);
    const middle = heightOfBoth(screen);

    screen.tapImage(PET_CAT.key);
    screen.tapImage(GIRL.key);

    expect(heightOfBoth(screen), 'right after the other answers').toBeCloseTo(middle, 2);
    screen.play(GLIDE_FRAMES - HALF_GLIDE + 1);
    expect(heightOfBoth(screen), 'at the end').toBeCloseTo(HEIGHT_AT_3, 2);
  });

  it('opens at once in the size of the saved age (TECH-114 bug 1 AC5)', () => {
    storage.setItem(STORAGE_KEY, JSON.stringify({ gender: 'girl', age: 3 }));

    const screen = openScreen();

    expect(heightOfBoth(screen), 'at the opening').toBeCloseTo(HEIGHT_AT_3, 2);
    screen.play(GLIDE_FRAMES + 1);
    expect(heightOfBoth(screen), 'later').toBeCloseTo(HEIGHT_AT_3, 2);
  });
});

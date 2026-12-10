import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  AGE_CHEEKS,
  AGE_HEADBAND,
  AGE_LAUGH_LINES,
  AGE_SMILE,
  BELT_GREY_WHITE,
  BELT_WHITE,
  BOY,
  BOY_BEARD,
  BOY_GI,
  BOY_HAIR,
  BOY_NO_GI,
  BOY_STUBBLE,
  GIRL,
  GIRL_BRAIDS,
  GIRL_BUN,
  GIRL_GI,
  GIRL_HAIR,
  GIRL_NO_GI,
  GIRL_PONYTAIL,
  KIMONO,
  WORN_BELT_GREY_WHITE,
  WORN_BELT_WHITE,
} from '../assets';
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
const AGE_MARK_MIN = '3';
const AGE_MARK_MAX = '50';
const NONE_MARK = 'Ø';
const BELT_Y = 620;
const KIMONO_TOP_Y = 900;
// the person boxes of row 1 stand at x 190 and x 530; the middle between them splits the row
const ROW_MIDDLE_X = 360;
const PERSON_HALF_SIZE = 125;
// a person box is 250 px; its picture fills 85 % of it, so a full-height person is 212.5 px tall and stands on y 150 + 106.25
const FULL_HEIGHT = 212.5;
const FEET_Y = 256.25;
const YOUNGEST_HEIGHT = 0.6 * FULL_HEIGHT;
const WHITE = 0xffffff;
const BLUE = 0x1f4fb4;
const BOY_HAIR_COLOR = 0x3b2a1e;
const GREY_HAIR = 0xb8b8b8;
// half of the way from 0x3B2A1E (59, 42, 30) to 0xB8B8B8 (184, 184, 184), each half rounded up or down
const HALF_GREY_BEARD = [0x79716b, 0x7a716b];
const GIRL_HAIR_COLOR = 0x7a4a26;
const LAST_OWN_HAIR_AGE = 40;
const CHILD = 10;
const ADULT = 30;
const YOUNGEST = 3;
const GROWN = 18;
const OLDEST = 50;

// an age inside each age group, with the pictures of the age that the person then shows and no others
const BOY_AGE_PICTURES: readonly (readonly [number, readonly string[]])[] = [
  [4, [AGE_CHEEKS.key, AGE_SMILE.key]],
  [8, [AGE_SMILE.key]],
  [15, [AGE_HEADBAND.key]],
  [20, [BOY_STUBBLE.key]],
  [35, [BOY_BEARD.key]],
  [47, [BOY_BEARD.key, AGE_LAUGH_LINES.key]],
];
const GIRL_AGE_PICTURES: readonly (readonly [number, readonly string[]])[] = [
  [4, [GIRL_BRAIDS.key, AGE_CHEEKS.key, AGE_SMILE.key]],
  [8, [GIRL_BRAIDS.key, AGE_SMILE.key]],
  [15, [GIRL_BRAIDS.key, AGE_HEADBAND.key]],
  [20, [GIRL_PONYTAIL.key]],
  [35, [GIRL_BUN.key]],
  [47, [GIRL_BUN.key, AGE_LAUGH_LINES.key]],
];
const AGE_PICTURES: readonly string[] = [
  AGE_CHEEKS,
  AGE_SMILE,
  AGE_HEADBAND,
  AGE_LAUGH_LINES,
  BOY_STUBBLE,
  BOY_BEARD,
  GIRL_BRAIDS,
  GIRL_PONYTAIL,
  GIRL_BUN,
].map((asset) => asset.key);

// the height of a person in px, 60 % of the full height at 3 and evenly up to the full height at 18, and the pictures of the age
const DEFAULT_AGE = 8;
const LOOK_AT_AGE: readonly { age: number; height: number; girl: readonly string[]; boy: readonly string[] }[] = [
  { age: 3, height: 127.5, girl: [GIRL_BRAIDS.key, AGE_CHEEKS.key], boy: [AGE_CHEEKS.key] },
  { age: 8, height: 155.833, girl: [GIRL_BRAIDS.key, AGE_TOOTH_GAP.key], boy: [AGE_TOOTH_GAP.key] },
  { age: 15, height: 195.5, girl: [GIRL_BRAIDS.key, AGE_HEADBAND.key], boy: [AGE_HEADBAND.key] },
  { age: 18, height: 212.5, girl: [GIRL_PONYTAIL.key], boy: [BOY_STUBBLE.key] },
  { age: 35, height: 212.5, girl: [GIRL_BUN.key], boy: [BOY_BEARD.key] },
  { age: 50, height: 212.5, girl: [GIRL_BUN.key, AGE_LAUGH_LINES.key], boy: [BOY_BEARD.key, AGE_LAUGH_LINES.key] },
];
const PERSONS = [
  { person: 'girl', body: GIRL.key, hair: GIRL_HAIR.key, hairColor: GIRL_HAIR_COLOR },
  { person: 'boy', body: BOY.key, hair: BOY_HAIR.key, hairColor: BOY_HAIR_COLOR },
] as const;
// the number settings of a tween that are not a property of its target
const TWEEN_SETTINGS: readonly string[] = ['duration', 'delay', 'hold', 'repeat', 'repeatDelay'];

type TweenConfig = { targets: Record<string, unknown> | Record<string, unknown>[]; onUpdate?: () => void; onComplete?: () => void };
type Handler = (...args: unknown[]) => unknown;
type Shown = {
  kind: string;
  x: number;
  y: number;
  width: number;
  height: number;
  originY: number;
  texture?: string;
  tint?: number;
  text: string;
  visible: boolean;
  destroyed: boolean;
  interactive: boolean;
  handlers: { event: string; fn: Handler }[];
};
type Person = 'girl' | 'boy';
type FakeScreen = {
  tapImage: (texture: string, tint?: number) => void;
  tapText: (text: string, near: { y: number }) => void;
  tapAge: (age: number) => void;
  // the shown layer of this picture on the given person, or undefined when the person does not show it
  layer: (person: Person, texture: string) => Shown | undefined;
  // every shown picture of the person: the body and its layers
  pictures: (person: Person) => Shown[];
  // the URL that the screen loads for this picture, or undefined when it loads none
  loadedUrl: (texture: string) => string | undefined;
};

class DeviceStorage {
  readonly items = new Map<string, string>();

  get length(): number {
    return this.items.size;
  }

  key(index: number): string | null {
    return [...this.items.keys()][index] ?? null;
  }

  getItem(key: string): string | null {
    return this.items.get(key) ?? null;
  }

  setItem(key: string, value: string): void {
    this.items.set(key, String(value));
  }

  removeItem(key: string): void {
    this.items.delete(key);
  }

  clear(): void {
    this.items.clear();
  }
}

function inputElement(): Record<string, unknown> {
  return { value: '', style: { cssText: '' }, addEventListener: () => undefined };
}

function openScreen(): FakeScreen {
  const shown: Shown[] = [];
  const loadedUrls = new Map<string, string>();

  const track = (kind: string, init: Partial<Shown>): Record<string, unknown> => {
    const item: Shown = {
      kind,
      x: 0,
      y: 0,
      width: 0,
      height: 0,
      originY: 0.5,
      text: '',
      visible: true,
      destroyed: false,
      interactive: false,
      handlers: [],
      ...init,
    };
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
            case 'displayWidth':
              return item.width;
            case 'displayHeight':
              return item.height;
            case 'originY':
              return item.originY;
            case 'text':
              return item.text;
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
            case 'setTint':
              return (tint: number) => {
                item.tint = tint;
                return self;
              };
            case 'clearTint':
              return () => {
                item.tint = undefined;
                return self;
              };
            case 'setText':
              return (text: string) => {
                item.text = text;
                return self;
              };
            case 'setPosition':
              return (x: number, y?: number) => {
                item.x = x;
                item.y = y ?? x;
                return self;
              };
            case 'destroy':
              return () => {
                item.destroyed = true;
              };
            default:
              return () => self;
          }
        },
      },
    );
    return self;
  };

  const container = {
    add: () => container,
    setPosition: () => container,
    setScale: () => container,
  };
  const add = {
    container: () => container,
    rectangle: (x: number, y: number, width: number, height: number) => track('rectangle', { x, y, width, height }),
    circle: (x: number, y: number, radius: number) => track('circle', { x, y, width: 2 * radius, height: 2 * radius }),
    image: (x: number, y: number, texture: string) => track('image', { x, y, texture }),
    text: (x: number, y: number, text: string) => track('text', { x, y, text }),
    dom: () => {
      const self = { setVisible: () => self, setPosition: () => self, setScale: () => self };
      return self;
    },
  };

  let running: TweenConfig[] = [];
  const finishTweens = (): void => {
    const finished = running;
    running = [];
    for (const config of finished) {
      for (const target of [config.targets].flat()) {
        for (const [property, value] of Object.entries(config)) {
          if (typeof value === 'number' && !TWEEN_SETTINGS.includes(property)) {
            target[property] = value;
          }
        }
      }
      config.onUpdate?.();
      config.onComplete?.();
    }
  };

  const evented = { on: () => undefined, once: () => undefined, off: () => undefined };
  const scene = new CharacterSetupScene();
  Object.assign(scene, {
    add,
    load: { svg: (key: string, url: string) => loadedUrls.set(key, url), image: () => undefined },
    scale: { width: WINDOW_WIDTH, height: WINDOW_HEIGHT, ...evented },
    events: evented,
    input: evented,
    tweens: {
      add: (config: TweenConfig) => {
        running.push(config);
      },
      killTweensOf: (targets: unknown) => {
        const stopped = [targets].flat();
        running = running.filter((config) => ![config.targets].flat().some((target) => stopped.includes(target)));
      },
    },
    registry: { set: () => undefined, get: () => undefined },
    scene: { start: () => undefined },
  });
  scene.preload();
  scene.create();
  finishTweens();

  const one = (items: Shown[], what: string): Shown => {
    const [item] = items;
    expect(item, what).toBeDefined();
    if (item === undefined) {
      throw new Error(`the screen does not show ${what}`);
    }
    return item;
  };
  const isShown = (s: Shown): boolean => s.visible && !s.destroyed;
  const texts = (text: string): Shown[] => shown.filter((s) => s.kind === 'text' && s.text === text);
  const ofPerson = (person: Person, s: Shown): boolean => (person === 'girl' ? s.x < ROW_MIDDLE_X : s.x > ROW_MIDDLE_X);
  const personRowImages = (person: Person): Shown[] => {
    const body = one(
      shown.filter((s) => s.kind === 'image' && s.texture === (person === 'girl' ? GIRL.key : BOY.key)),
      `the ${person}`,
    );
    return shown.filter((s) => s.kind === 'image' && isShown(s) && Math.abs(s.y - body.y) <= PERSON_HALF_SIZE && ofPerson(person, s));
  };

  const tapAt = (x: number, y: number): void => {
    const hits = shown.filter((s) => s.interactive && isShown(s) && Math.abs(x - s.x) <= s.width / 2 && Math.abs(y - s.y) <= s.height / 2);
    const top = hits[hits.length - 1];
    expect(top, `something answers a tap at (${x}, ${y})`).toBeDefined();
    for (const handler of top?.handlers.filter((h) => h.event === 'pointerdown') ?? []) {
      handler.fn({ isDown: true }, x - (top?.x ?? 0) + (top?.width ?? 0) / 2, y - (top?.y ?? 0) + (top?.height ?? 0) / 2);
    }
    finishTweens();
  };

  // the marks 3 and 50 stand on one line under the age picker; the shown age can read 3 or 50 too, on another line
  const ageMark = (mark: string): Shown => {
    const max = one(
      texts(AGE_MARK_MAX).filter((t) => texts(AGE_MARK_MIN).some((m) => m.y === t.y)),
      'the age mark 50',
    );
    return mark === AGE_MARK_MAX ? max : one(texts(mark).filter((t) => t.y === max.y), `the age mark ${mark}`);
  };

  return {
    tapImage: (texture, tint) => {
      const target = one(
        shown.filter((s) => s.kind === 'image' && s.texture === texture && (tint === undefined || s.tint === tint)),
        `the picture ${texture}`,
      );
      tapAt(target.x, target.y);
    },
    tapText: (text, near) => {
      const target = one(
        texts(text).sort((a, b) => Math.abs(a.y - near.y) - Math.abs(b.y - near.y)),
        `the text ${text}`,
      );
      tapAt(target.x, target.y);
    },
    tapAge: (age) => {
      const min = ageMark(AGE_MARK_MIN);
      const max = ageMark(AGE_MARK_MAX);
      const control = one(
        shown.filter((s) => s.interactive && s.x - s.width / 2 <= min.x && s.x + s.width / 2 >= max.x),
        'the age picker',
      );
      tapAt(min.x + ((max.x - min.x) * (age - 3)) / (50 - 3), control.y);
    },
    layer: (person, texture) => personRowImages(person).find((s) => s.texture === texture),
    pictures: (person) => personRowImages(person),
    loadedUrl: (texture) => loadedUrls.get(texture),
  };
}

function shownLayer(screen: FakeScreen, person: Person, texture: string): Shown {
  const layer = screen.layer(person, texture);
  expect(layer, `the ${person} shows ${texture}`).toBeDefined();
  if (layer === undefined) {
    throw new Error(`the ${person} does not show ${texture}`);
  }
  return layer;
}

function agePictures(screen: FakeScreen, person: Person): string[] {
  return screen
    .pictures(person)
    .map((picture) => picture.texture ?? '')
    .filter((texture) => AGE_PICTURES.includes(texture))
    .sort();
}

function feetY(picture: Shown): number {
  return picture.y + (1 - picture.originY) * picture.height;
}

function expectBothAtAge(screen: FakeScreen, age: number): void {
  const look = LOOK_AT_AGE.find((other) => other.age === age);
  if (look === undefined) {
    throw new Error(`the test has no look at the age ${age}`);
  }
  for (const { person, hair, hairColor } of PERSONS) {
    expect(agePictures(screen, person), `age details of the ${person} at ${age}`).toEqual([...look[person]].sort());
    expect(shownLayer(screen, person, hair).tint, `hair of the ${person} at ${age}`).toBe(age === OLDEST ? GREY_HAIR : hairColor);
    for (const picture of screen.pictures(person)) {
      expect(picture.height, `height of ${picture.texture} at ${age}`).toBeCloseTo(look.height, 2);
      expect(picture.width, `width of ${picture.texture} at ${age}`).toBeCloseTo(look.height, 2);
      expect(feetY(picture), `feet of ${picture.texture} at ${age}`).toBeCloseTo(FEET_Y, 2);
    }
  }
}

function expectPlainClothes(screen: FakeScreen, person: Person): void {
  expect(shownLayer(screen, person, person === 'girl' ? GIRL_GI.key : BOY_GI.key).tint ?? WHITE, `white kimono of the ${person}`).toBe(WHITE);
  expect(screen.layer(person, WORN_BELT_GREY_WHITE.key), `no grey-white belt on the ${person}`).toBeUndefined();
  expect(screen.layer(person, WORN_BELT_WHITE.key), `no white belt on the ${person}`).toBeUndefined();
}

describe('CharacterSetupScene look of the chosen person', () => {
  let storage: DeviceStorage;

  beforeEach(() => {
    storage = new DeviceStorage();
    vi.stubGlobal('document', { createElement: () => inputElement() });
    vi.stubGlobal('localStorage', storage);
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('dresses the chosen girl in a kimono of the tapped color', () => {
    const screen = openScreen();
    screen.tapImage(GIRL.key);
    screen.tapImage(KIMONO.key, BLUE);

    expect(shownLayer(screen, 'girl', GIRL_GI.key).tint, 'kimono color').toBe(BLUE);
    expect(screen.layer('girl', GIRL_NO_GI.key), 'no rash guard').toBeUndefined();
  });

  it('shows a rash guard and shorts instead of a kimono on "no kimono"', () => {
    const screen = openScreen();
    screen.tapImage(BOY.key);
    screen.tapText(NONE_MARK, { y: KIMONO_TOP_Y });

    expect(screen.layer('boy', BOY_NO_GI.key), 'rash guard and shorts').toBeDefined();
    expect(screen.layer('boy', BOY_GI.key), 'no kimono').toBeUndefined();
  });

  it('puts the tapped grey-white belt on the waist of the chosen boy', () => {
    const screen = openScreen();
    screen.tapImage(BOY.key);
    screen.tapImage(BELT_GREY_WHITE.key);

    expect(screen.layer('boy', WORN_BELT_GREY_WHITE.key), 'grey-white belt worn').toBeDefined();
    expect(screen.layer('boy', WORN_BELT_WHITE.key), 'no white belt').toBeUndefined();
  });

  it('takes the worn belt off on "no belt"', () => {
    const screen = openScreen();
    screen.tapImage(GIRL.key);
    screen.tapImage(BELT_WHITE.key);
    expect(screen.layer('girl', WORN_BELT_WHITE.key), 'white belt worn after its tap').toBeDefined();

    screen.tapText(NONE_MARK, { y: BELT_Y });

    expect(screen.layer('girl', WORN_BELT_WHITE.key), 'no white belt').toBeUndefined();
    expect(screen.layer('girl', WORN_BELT_GREY_WHITE.key), 'no grey-white belt').toBeUndefined();
  });

  it('gives the chosen boy a beard as a grown man and none as a child', () => {
    const screen = openScreen();
    screen.tapImage(BOY.key);
    screen.tapAge(ADULT);
    expect(screen.layer('boy', BOY_BEARD.key), 'beard at 30').toBeDefined();

    screen.tapAge(CHILD);

    expect(screen.layer('boy', BOY_BEARD.key), 'no beard at 10').toBeUndefined();
  });

  it('gives the chosen girl braids as a child and none as a grown woman', () => {
    const screen = openScreen();
    screen.tapImage(GIRL.key);
    screen.tapAge(CHILD);
    expect(screen.layer('girl', GIRL_BRAIDS.key), 'braids at 10').toBeDefined();

    screen.tapAge(ADULT);

    expect(screen.layer('girl', GIRL_BRAIDS.key), 'no braids at 30').toBeUndefined();
  });

  it('colors the hair of a 50-year-old man fully grey and his beard half grey (AC6)', () => {
    const screen = openScreen();
    screen.tapImage(BOY.key);
    screen.tapAge(OLDEST);

    expect(shownLayer(screen, 'boy', BOY_HAIR.key).tint, 'hair').toBe(GREY_HAIR);
    expect(HALF_GREY_BEARD, 'colors of a half-grey beard').toContain(shownLayer(screen, 'boy', BOY_BEARD.key).tint);
  });

  it('keeps the own color of the hair, the beard and the bun at 40, and greys the bun with the hair at 50 (AC6)', () => {
    const screen = openScreen();
    screen.tapImage(BOY.key);
    screen.tapAge(LAST_OWN_HAIR_AGE);

    expect(shownLayer(screen, 'boy', BOY_HAIR.key).tint, 'hair of the man at 40').toBe(BOY_HAIR_COLOR);
    expect(shownLayer(screen, 'boy', BOY_BEARD.key).tint, 'beard at 40').toBe(BOY_HAIR_COLOR);

    screen.tapImage(GIRL.key);

    expect(shownLayer(screen, 'girl', GIRL_BUN.key).tint, 'bun at 40').toBe(GIRL_HAIR_COLOR);

    screen.tapAge(OLDEST);

    expect(shownLayer(screen, 'girl', GIRL_BUN.key).tint, 'bun at 50').toBe(GREY_HAIR);
  });

  it('shows on the chosen boy the pictures of each age group and no other (AC7)', () => {
    const screen = openScreen();
    screen.tapImage(BOY.key);

    for (const [age, pictures] of BOY_AGE_PICTURES) {
      screen.tapAge(age);

      expect(agePictures(screen, 'boy'), `boy at ${age}`).toEqual([...pictures].sort());
    }
  });

  it('shows on the chosen girl the pictures of each age group and no other (AC7)', () => {
    const screen = openScreen();
    screen.tapImage(GIRL.key);

    for (const [age, pictures] of GIRL_AGE_PICTURES) {
      screen.tapAge(age);

      expect(agePictures(screen, 'girl'), `girl at ${age}`).toEqual([...pictures].sort());
    }
  });

  it('keeps the pictures of the age on both persons on a switch of gender', () => {
    const screen = openScreen();
    screen.tapImage(BOY.key);
    screen.tapAge(OLDEST);
    expect(agePictures(screen, 'boy'), 'old man').toEqual([BOY_BEARD.key, AGE_LAUGH_LINES.key].sort());

    screen.tapImage(GIRL.key);

    expect(agePictures(screen, 'girl'), 'old woman').toEqual([GIRL_BUN.key, AGE_LAUGH_LINES.key].sort());
    expect(agePictures(screen, 'boy'), 'the man stays old').toEqual([BOY_BEARD.key, AGE_LAUGH_LINES.key].sort());
  });

  it('loads the picture of the child\'s smile (AC1)', () => {
    expect(openScreen().loadedUrl(AGE_SMILE.key)).toBe(AGE_SMILE.url);
  });

  it('takes the smile off the child who is no longer chosen (AC3)', () => {
    const screen = openScreen();
    screen.tapImage(BOY.key);
    screen.tapAge(CHILD);
    expect(agePictures(screen, 'boy'), 'the chosen boy').toEqual([AGE_SMILE.key]);

    screen.tapImage(GIRL.key);

    expect(screen.layer('girl', AGE_SMILE.key), 'the girl smiles now').toBeDefined();
    expect(agePictures(screen, 'boy'), 'the boy has the plain mouth again').toEqual([]);
  });

  it('draws a 3-year-old at 60 % of the full height with the feet on the same line', () => {
    const screen = openScreen();
    screen.tapImage(GIRL.key);
    screen.tapAge(YOUNGEST);

    const pictures = screen.pictures('girl');
    expect(pictures.length, 'the body and at least one layer').toBeGreaterThan(1);
    for (const picture of pictures) {
      expect(picture.height, `height of ${picture.texture}`).toBeCloseTo(YOUNGEST_HEIGHT, 3);
      expect(picture.width, `width of ${picture.texture}`).toBeCloseTo(YOUNGEST_HEIGHT, 3);
      expect(feetY(picture), `feet of ${picture.texture}`).toBeCloseTo(FEET_Y, 3);
    }
  });

  it('grows the chosen child back to the full height at 18', () => {
    const screen = openScreen();
    screen.tapImage(BOY.key);
    screen.tapAge(YOUNGEST);
    expect(shownLayer(screen, 'boy', BOY.key).height, 'small at 3').toBeCloseTo(YOUNGEST_HEIGHT, 3);

    screen.tapAge(GROWN);

    for (const picture of screen.pictures('boy')) {
      expect(picture.height, `height of ${picture.texture}`).toBeCloseTo(FULL_HEIGHT, 3);
      expect(feetY(picture), `feet of ${picture.texture}`).toBeCloseTo(FEET_Y, 3);
    }
  });

  it('opens on a first launch with the girl and the boy both 8 years old (TECH-114 bug 1 AC1)', () => {
    const screen = openScreen();

    expectBothAtAge(screen, DEFAULT_AGE);
  });

  it('opens with the girl and the boy both at the saved age, with or without a saved gender (TECH-114 bug 1 AC2)', () => {
    for (const saved of [{ age: YOUNGEST }, { age: OLDEST, gender: 'girl' }, { age: GROWN, gender: 'boy' }]) {
      storage.setItem(STORAGE_KEY, JSON.stringify(saved));

      expectBothAtAge(openScreen(), saved.age);
    }
  });

  it('opens with both at 8 when the saved age is not an age of the game (TECH-114 bug 1 AC2)', () => {
    for (const age of [YOUNGEST - 1, OLDEST + 1, 7.5, '15', null]) {
      storage.setItem(STORAGE_KEY, JSON.stringify({ gender: 'girl', age }));

      expectBothAtAge(openScreen(), DEFAULT_AGE);
    }
  });

  it('changes the girl and the boy together through every age group with nobody chosen (TECH-114 bug 1 AC3)', () => {
    const screen = openScreen();

    for (const { age } of LOOK_AT_AGE) {
      screen.tapAge(age);

      expectBothAtAge(screen, age);
    }
  });

  it('changes the girl and the boy together, up to the ends of the age line, with either of them chosen (TECH-114 bug 1 AC3)', () => {
    for (const { body } of PERSONS) {
      const screen = openScreen();
      screen.tapImage(body);

      for (const { age } of [...LOOK_AT_AGE].reverse()) {
        screen.tapAge(age);

        expectBothAtAge(screen, age);
      }
    }
  });

  it('changes no size and no age detail on a choice of the girl, then the boy (TECH-114 bug 1 AC4)', () => {
    for (const { age } of LOOK_AT_AGE) {
      const screen = openScreen();
      screen.tapAge(age);

      for (const body of [GIRL.key, BOY.key, BOY.key, GIRL.key]) {
        screen.tapImage(body);

        expectBothAtAge(screen, age);
      }
    }
  });

  it('dresses only the chosen person in the chosen kimono and belt, while both show the age (TECH-114 bug 1 AC4)', () => {
    const screen = openScreen();
    screen.tapImage(KIMONO.key, BLUE);
    screen.tapImage(BELT_GREY_WHITE.key);
    screen.tapAge(OLDEST);
    expectPlainClothes(screen, 'girl');
    expectPlainClothes(screen, 'boy');

    screen.tapImage(GIRL.key);

    expect(shownLayer(screen, 'girl', GIRL_GI.key).tint, 'the chosen girl in blue').toBe(BLUE);
    expect(screen.layer('girl', WORN_BELT_GREY_WHITE.key), 'belt of the chosen girl').toBeDefined();
    expectPlainClothes(screen, 'boy');
    expectBothAtAge(screen, OLDEST);

    screen.tapImage(BOY.key);

    expect(shownLayer(screen, 'boy', BOY_GI.key).tint, 'the chosen boy in blue').toBe(BLUE);
    expect(screen.layer('boy', WORN_BELT_GREY_WHITE.key), 'belt of the chosen boy').toBeDefined();
    expectPlainClothes(screen, 'girl');
    expectBothAtAge(screen, OLDEST);
  });

  it('moves the look to the other person on a switch of gender', () => {
    const screen = openScreen();
    screen.tapImage(GIRL.key);
    screen.tapImage(KIMONO.key, BLUE);
    expect(shownLayer(screen, 'girl', GIRL_GI.key).tint, 'girl in blue first').toBe(BLUE);

    screen.tapImage(BOY.key);

    expect(shownLayer(screen, 'boy', BOY_GI.key).tint, 'boy in blue').toBe(BLUE);
    expect(shownLayer(screen, 'girl', GIRL_GI.key).tint ?? WHITE, 'girl back in white').toBe(WHITE);
  });

  it('shows the same look of the saved answers when the screen opens again', () => {
    const first = openScreen();
    first.tapImage(GIRL.key);
    first.tapImage(KIMONO.key, BLUE);
    first.tapImage(BELT_WHITE.key);
    first.tapAge(OLDEST);

    const screen = openScreen();

    expect(shownLayer(screen, 'girl', GIRL_GI.key).tint, 'blue kimono').toBe(BLUE);
    expect(screen.layer('girl', WORN_BELT_WHITE.key), 'white belt worn').toBeDefined();
    expect(shownLayer(screen, 'girl', GIRL_HAIR.key).tint, 'grey hair').toBe(GREY_HAIR);
    expect(screen.layer('girl', GIRL_BRAIDS.key), 'no braids').toBeUndefined();
    expect(shownLayer(screen, 'boy', BOY_GI.key).tint ?? WHITE, 'the boy keeps the white kimono').toBe(WHITE);
  });
});

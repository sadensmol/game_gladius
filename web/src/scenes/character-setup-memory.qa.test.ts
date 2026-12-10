import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  BELT_GREY_WHITE,
  BELT_WHITE,
  BOY,
  BOY_GI,
  GIRL,
  GIRL_GI,
  KIMONO,
  PET_CAT,
  PET_DOG,
  PET_RABBIT,
  WORN_BELT_GREY_WHITE,
} from '../assets';
import { KIMONO_COLORS, NAME_MAX_LENGTH } from '../character';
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
const REGISTRY_KEY = 'character';
const TRAINING_KEY = 'training';
const NAME = 'Аня';
const OTHER_NAME = 'Ася';
const PET_NAME = 'Мурка';
const DOG_NAME = 'Рекс';
const AGE = 7;
const OLDEST = 50;
const AGE_MARK_MIN = '3';
const AGE_MARK_MAX = '50';
const DEFAULT_AGE = 8;
const NONE_MARK = 'Ø';
// the screen speaks Georgian on a first launch
const NAME_LABEL = 'რა გქვია?';
const AGE_LABEL = 'რამდენი წლის ხარ?';
const PET_NAME_LABEL = 'რა ჰქვია შენს ცხოველს?';
const READY = 'მზადაა';
const BELT_Y = 620;
const KIMONO_TOP_Y = 900;
const PLACE_TOLERANCE = 0.5;

type Handler = (...args: unknown[]) => unknown;
type Shown = {
  kind: string;
  x: number;
  y: number;
  width: number;
  height: number;
  texture?: string;
  tint?: number;
  text: string;
  visible: boolean;
  interactive: boolean;
  handlers: { event: string; fn: Handler }[];
};
type Field = { value: string; fire: (event: string) => void };
type DomShown = { x: number; y: number; visible: boolean; field: Field };
type FakeScreen = {
  registry: Map<string, unknown>;
  starts: string[];
  tapImage: (texture: string, tint?: number) => void;
  tapText: (text: string, near?: { y: number }) => void;
  tapFloor: (floor: number) => void;
  tapAge: (age: number) => void;
  type: (label: string, value: string) => void;
  field: (label: string) => Field;
  fieldShown: (label: string) => boolean;
  framedImage: (texture: string, tint?: number) => boolean;
  framedText: (text: string, near: { y: number }) => boolean;
  framedFloor: (floor: number) => boolean;
  frameCount: () => number;
  shownAge: () => string;
  knob: () => { x: number; visible: boolean };
  ageMarkX: (mark: string) => number;
  imageY: (texture: string) => number;
  // the colors of the shown pictures of this texture
  shownTints: (texture: string) => (number | undefined)[];
};

// a Map-backed Storage, as strict as the browser's: absent keys read as null, values are kept as strings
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

// a browser that refuses every read of its storage, like a private window, but still takes writes
class ReadBlockedStorage extends DeviceStorage {
  override getItem(_key: string): string | null {
    throw new Error('SecurityError: the storage is blocked');
  }
}

function inputElement(): Field & Record<string, unknown> {
  const handlers: { event: string; fn: Handler }[] = [];
  return {
    value: '',
    style: { cssText: '' },
    addEventListener: (event: string, fn: Handler) => {
      handlers.push({ event, fn });
    },
    fire: (event: string) => {
      for (const handler of handlers.filter((h) => h.event === event)) {
        handler.fn();
      }
    },
  };
}

function openScreen(): FakeScreen {
  const shown: Shown[] = [];
  const domElements: DomShown[] = [];
  const registry = new Map<string, unknown>();
  const starts: string[] = [];

  const track = (kind: string, init: Partial<Shown>): Record<string, unknown> => {
    const item: Shown = { kind, x: 0, y: 0, width: 0, height: 0, text: '', visible: true, interactive: false, handlers: [], ...init };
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
            case 'setTint':
              return (tint: number) => {
                item.tint = tint;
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
    dom: (x: number, y: number, node: Field) => {
      const element: DomShown = { x, y, visible: true, field: node };
      domElements.push(element);
      const self = {
        setVisible: (visible: boolean) => {
          element.visible = visible;
          return self;
        },
        setPosition: (newX: number, newY: number) => {
          element.x = newX;
          element.y = newY;
          return self;
        },
        setScale: () => self,
      };
      return self;
    },
  };

  const evented = { on: () => undefined, once: () => undefined, off: () => undefined };
  const scene = new CharacterSetupScene();
  Object.assign(scene, {
    add,
    load: { svg: () => undefined, image: () => undefined },
    scale: { width: WINDOW_WIDTH, height: WINDOW_HEIGHT, ...evented },
    events: evented,
    input: evented,
    tweens: { add: () => undefined, killTweensOf: () => undefined },
    registry: { set: (key: string, value: unknown) => registry.set(key, value), get: (key: string) => registry.get(key) },
    scene: { start: (key: string) => starts.push(key) },
  });
  scene.preload();
  scene.create();

  const one = (items: Shown[], what: string): Shown => {
    const [item] = items;
    expect(item, what).toBeDefined();
    if (item === undefined) {
      throw new Error(`the screen does not show ${what}`);
    }
    return item;
  };
  const texts = (text: string): Shown[] => shown.filter((s) => s.kind === 'text' && s.text === text);
  const nearest = (text: string, near?: { y: number }): Shown =>
    one(
      texts(text).sort((a, b) => Math.abs(a.y - (near?.y ?? a.y)) - Math.abs(b.y - (near?.y ?? b.y))),
      `the text ${text}`,
    );
  const image = (texture: string, tint?: number): Shown =>
    one(
      shown.filter((s) => s.kind === 'image' && s.texture === texture && (tint === undefined || s.tint === tint)),
      `the picture ${texture}`,
    );
  const floorText = (floor: number): Shown => {
    const floorX = one(texts('1'), 'floor 1').x;
    return one(
      texts(String(floor)).filter((t) => t.x === floorX),
      `floor ${floor}`,
    );
  };

  const tapAt = (x: number, y: number): void => {
    const hits = shown.filter((s) => s.interactive && s.visible && Math.abs(x - s.x) <= s.width / 2 && Math.abs(y - s.y) <= s.height / 2);
    const top = hits[hits.length - 1];
    expect(top, `something answers a tap at (${x}, ${y})`).toBeDefined();
    for (const handler of top?.handlers.filter((h) => h.event === 'pointerdown') ?? []) {
      handler.fn({ isDown: true }, x - (top?.x ?? 0) + (top?.width ?? 0) / 2, y - (top?.y ?? 0) + (top?.height ?? 0) / 2);
    }
  };

  // a choice is marked by a shown frame: a bigger outline, not tappable, around the tappable box of the choice
  const isFrame = (s: Shown, box: Shown): boolean =>
    s.kind === 'rectangle' && !s.interactive && s.visible && s.x === box.x && s.y === box.y && s.width > box.width && s.height > box.height;
  const boxAt = (anchor: Shown): Shown =>
    one(
      shown.filter((s) => s.kind === 'rectangle' && s.interactive && s.x === anchor.x && s.y === anchor.y),
      `the tappable box at (${anchor.x}, ${anchor.y})`,
    );
  const framed = (anchor: Shown): boolean => {
    const box = boxAt(anchor);
    return shown.some((s) => isFrame(s, box));
  };

  const domUnder = (label: string): DomShown => {
    const labelY = one(texts(label), `the label ${label}`).y;
    const [under] = domElements.filter((d) => d.y > labelY).sort((a, b) => a.y - b.y);
    expect(under, `a text field under ${label}`).toBeDefined();
    if (under === undefined) {
      throw new Error(`the screen has no text field under ${label}`);
    }
    return under;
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
    registry,
    starts,
    tapImage: (texture, tint) => {
      const target = image(texture, tint);
      tapAt(target.x, target.y);
    },
    tapText: (text, near) => {
      const target = nearest(text, near);
      tapAt(target.x, target.y);
    },
    tapFloor: (floor) => {
      const target = floorText(floor);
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
    type: (label, value) => {
      const field = domUnder(label).field;
      field.value = value;
      field.fire('input');
    },
    field: (label) => domUnder(label).field,
    fieldShown: (label) => domUnder(label).visible,
    framedImage: (texture, tint) => framed(image(texture, tint)),
    framedText: (text, near) => framed(nearest(text, near)),
    framedFloor: (floor) => framed(floorText(floor)),
    frameCount: () => shown.filter((box) => box.kind === 'rectangle' && box.interactive && shown.some((s) => isFrame(s, box))).length,
    // the age number stands on the row of its question, right of it
    shownAge: () => {
      const label = one(texts(AGE_LABEL), 'the age question');
      return one(
        shown.filter((s) => s.kind === 'text' && s.y === label.y && s.x > label.x),
        'the shown age',
      ).text;
    },
    knob: () => {
      const knob = one(
        shown.filter((s) => s.kind === 'circle'),
        'the age knob',
      );
      return { x: knob.x, visible: knob.visible };
    },
    ageMarkX: (mark) => ageMark(mark).x,
    imageY: (texture) => image(texture).y,
    shownTints: (texture) => shown.filter((s) => s.kind === 'image' && s.texture === texture && s.visible).map((s) => s.tint),
  };
}

function tintOf(key: 'blue' | 'black'): number {
  const color = KIMONO_COLORS.find((c) => c.key === key);
  if (color === undefined) {
    throw new Error(`the kimono colors have no ${key}`);
  }
  return color.hex;
}

function blueTint(): number {
  return tintOf('blue');
}

function expectFirstLaunch(screen: FakeScreen): void {
  expect(screen.framedImage(BELT_WHITE.key), 'white belt marked').toBe(true);
  expect(screen.framedImage(KIMONO.key, tintOf('black')), 'black kimono marked').toBe(true);
  expect(screen.framedFloor(1), 'floor 1 marked').toBe(true);
  expect(screen.shownAge(), 'age 8 shown').toBe(String(DEFAULT_AGE));
  expect(screen.knob().visible, 'knob shown').toBe(true);
  expect(screen.frameCount(), 'only the belt, the kimono and the floor are marked').toBe(3);
  expect(screen.field(NAME_LABEL).value, 'no name').toBe('');
  expect(screen.fieldShown(PET_NAME_LABEL), 'no pet name field').toBe(false);
}

function answerEveryRow(screen: FakeScreen): void {
  screen.tapImage(GIRL.key);
  screen.type(NAME_LABEL, NAME);
  screen.tapAge(AGE);
  screen.tapImage(BELT_WHITE.key);
  screen.tapFloor(3);
  screen.tapImage(PET_CAT.key);
  screen.type(PET_NAME_LABEL, PET_NAME);
  screen.tapImage(KIMONO.key, blueTint());
}

function petNone(screen: FakeScreen): { y: number } {
  return { y: screen.imageY(PET_CAT.key) };
}

describe('CharacterSetupScene saved answers', () => {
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

  it('opens for a new player with a white belt, a black kimono, floor 1 and age 8 chosen, and no gender, name or pet (AC3)', () => {
    const screen = openScreen();

    expectFirstLaunch(screen);
    expect(screen.framedImage(GIRL.key), 'girl not marked').toBe(false);
    expect(screen.framedImage(BOY.key), 'boy not marked').toBe(false);
    expect(screen.framedImage(PET_CAT.key), 'cat not marked').toBe(false);
    expect(screen.framedText(NONE_MARK, petNone(screen)), '"no pet" not marked').toBe(false);
  });

  it('keeps "no belt" and "no kimono" of an earlier opening and fills only the other rows with defaults (AC4)', () => {
    storage.setItem(STORAGE_KEY, JSON.stringify({ belt: 'none', kimono: 'none' }));

    const screen = openScreen();

    expect(screen.framedText(NONE_MARK, { y: BELT_Y }), '"no belt" marked').toBe(true);
    expect(screen.framedImage(BELT_WHITE.key), 'white belt not marked').toBe(false);
    expect(screen.framedText(NONE_MARK, { y: KIMONO_TOP_Y }), '"no kimono" marked').toBe(true);
    expect(screen.framedImage(KIMONO.key, tintOf('black')), 'black kimono not marked').toBe(false);
    expect(screen.framedFloor(1), 'floor 1 marked').toBe(true);
    expect(screen.shownAge(), 'age').toBe(String(DEFAULT_AGE));
  });

  it('keeps the answers a player put in place of the defaults when the screen opens again (AC4)', () => {
    const first = openScreen();
    first.tapImage(BELT_GREY_WHITE.key);
    first.tapFloor(5);

    const screen = openScreen();

    expect(screen.framedImage(BELT_GREY_WHITE.key), 'grey-white belt marked').toBe(true);
    expect(screen.framedImage(BELT_WHITE.key), 'white belt not marked').toBe(false);
    expect(screen.framedFloor(5), 'floor 5 marked').toBe(true);
    expect(screen.framedFloor(1), 'floor 1 not marked').toBe(false);
    expect(screen.framedImage(KIMONO.key, tintOf('black')), 'black kimono marked').toBe(true);
    expect(screen.shownAge(), 'age').toBe(String(DEFAULT_AGE));
  });

  it('shows every answer of an earlier opening when the screen opens again, without a tap on the ready button', () => {
    answerEveryRow(openScreen());

    const screen = openScreen();

    expect(screen.framedImage(GIRL.key), 'girl marked').toBe(true);
    expect(screen.framedImage(BOY.key), 'boy not marked').toBe(false);
    expect(screen.field(NAME_LABEL).value, 'name').toBe(NAME);
    expect(screen.shownAge(), 'age').toBe(String(AGE));
    expect(screen.framedImage(BELT_WHITE.key), 'white belt marked').toBe(true);
    expect(screen.framedFloor(3), 'floor 3 marked').toBe(true);
    expect(screen.framedFloor(1), 'floor 1 not marked').toBe(false);
    expect(screen.framedImage(PET_CAT.key), 'cat marked').toBe(true);
    expect(screen.fieldShown(PET_NAME_LABEL), 'pet name field shown').toBe(true);
    expect(screen.field(PET_NAME_LABEL).value, 'pet name').toBe(PET_NAME);
    expect(screen.framedImage(KIMONO.key, blueTint()), 'blue kimono marked').toBe(true);
    expect(screen.frameCount(), 'one mark in each of the five rows of choices').toBe(5);
  });

  it('saves each answer as soon as it is given: after two changed answers the next opening shows the last ones and the defaults', () => {
    const first = openScreen();
    first.tapImage(GIRL.key);
    first.type(NAME_LABEL, NAME);
    first.tapImage(BOY.key);
    first.type(NAME_LABEL, OTHER_NAME);

    const screen = openScreen();

    expect(screen.framedImage(BOY.key), 'boy marked').toBe(true);
    expect(screen.framedImage(GIRL.key), 'girl not marked').toBe(false);
    expect(screen.field(NAME_LABEL).value, 'name').toBe(OTHER_NAME);
    expect(screen.frameCount(), 'the gender and the three default answers are marked').toBe(4);
    expect(screen.shownAge(), 'default age').toBe(String(DEFAULT_AGE));
    expect(screen.fieldShown(PET_NAME_LABEL), 'no pet name field').toBe(false);
    screen.tapText(READY);
    expect(screen.starts, 'the ready button does not work with unanswered rows').toEqual([]);
  });

  it('forgets the saved pet name when "no pet" is chosen after a named pet', () => {
    const first = openScreen();
    first.tapImage(PET_CAT.key);
    first.type(PET_NAME_LABEL, PET_NAME);
    first.tapText(NONE_MARK, petNone(first));

    const screen = openScreen();

    expect(screen.framedText(NONE_MARK, petNone(screen)), '"no pet" marked').toBe(true);
    expect(screen.framedImage(PET_CAT.key), 'cat not marked').toBe(false);
    expect(screen.fieldShown(PET_NAME_LABEL), 'no pet name field').toBe(false);
    screen.tapImage(PET_CAT.key);
    expect(screen.field(PET_NAME_LABEL).value, 'the pet name field is empty after a new tap on the cat').toBe('');
  });

  it('lets the ready button work at once on a screen opened with every row saved, keeping the same character', () => {
    answerEveryRow(openScreen());

    const screen = openScreen();
    screen.tapText(READY);

    expect(screen.registry.get(REGISTRY_KEY)).toStrictEqual({
      gender: 'girl',
      name: NAME,
      age: AGE,
      belt: 'white',
      floor: 3,
      pet: 'cat',
      petName: PET_NAME,
      kimono: 'blue',
    });
    expect(screen.starts).toEqual([TRAINING_KEY]);
  });

  it('shows a saved age of 50 with its number and the knob at the 50 mark', () => {
    openScreen().tapAge(OLDEST);

    const screen = openScreen();

    expect(screen.shownAge()).toBe(String(OLDEST));
    expect(screen.knob().visible, 'knob shown').toBe(true);
    expect(Math.abs(screen.knob().x - screen.ageMarkX(AGE_MARK_MAX)), 'knob at the 50 mark').toBeLessThanOrEqual(PLACE_TOLERANCE);
  });

  it('puts the defaults in place of the out-of-range values of a saved record, and answering still works (AC4)', () => {
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        gender: 'girl',
        name: 'А'.repeat(NAME_MAX_LENGTH + 1),
        age: 99,
        belt: 'purple',
        floor: 3,
        pet: 'none',
        petName: DOG_NAME,
        kimono: 'blue',
      }),
    );

    const screen = openScreen();

    expect(screen.framedImage(GIRL.key), 'girl marked').toBe(true);
    expect(screen.framedFloor(3), 'floor 3 marked').toBe(true);
    expect(screen.framedText(NONE_MARK, petNone(screen)), '"no pet" marked').toBe(true);
    expect(screen.framedImage(KIMONO.key, blueTint()), 'blue kimono marked').toBe(true);
    expect(screen.field(NAME_LABEL).value, 'a too long name is dropped').toBe('');
    expect(screen.shownAge(), 'age 99 becomes the default age').toBe(String(DEFAULT_AGE));
    expect(screen.framedImage(BELT_WHITE.key), 'an unknown belt becomes the white belt').toBe(true);
    expect(screen.frameCount(), 'five rows marked').toBe(5);

    screen.type(NAME_LABEL, NAME);
    screen.tapAge(AGE);
    screen.tapText(READY);

    expect(screen.registry.get(REGISTRY_KEY)).toStrictEqual({
      gender: 'girl',
      name: NAME,
      age: AGE,
      belt: 'white',
      floor: 3,
      pet: 'none',
      kimono: 'blue',
    });
  });

  it('puts the defaults in place of saved answers of the wrong type and keeps the valid ones (AC4)', () => {
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        gender: 'boy',
        name: 42,
        age: '7',
        belt: 'none',
        floor: '3',
        pet: 'dog',
        petName: DOG_NAME,
        kimono: 'purple',
      }),
    );

    const screen = openScreen();

    expect(screen.framedImage(BOY.key), 'boy marked').toBe(true);
    expect(screen.framedText(NONE_MARK, { y: BELT_Y }), '"no belt" marked').toBe(true);
    expect(screen.framedImage(PET_DOG.key), 'dog marked').toBe(true);
    expect(screen.field(PET_NAME_LABEL).value, 'pet name').toBe(DOG_NAME);
    expect(screen.field(NAME_LABEL).value, 'a number is not a name').toBe('');
    expect(screen.shownAge(), 'a text is not an age').toBe(String(DEFAULT_AGE));
    expect(screen.framedFloor(3), 'a text is not a floor').toBe(false);
    expect(screen.framedFloor(1), 'floor 1 marked instead').toBe(true);
    expect(screen.framedImage(KIMONO.key, tintOf('black')), 'an unknown kimono becomes the black one').toBe(true);
    expect(screen.frameCount(), 'five rows marked').toBe(5);
  });

  it('opens with the defaults over a damaged record and saves new answers over it (AC4)', () => {
    storage.setItem(STORAGE_KEY, '{"gender":"girl",');

    const first = openScreen();

    expectFirstLaunch(first);
    first.tapImage(GIRL.key);
    first.type(NAME_LABEL, NAME);

    const screen = openScreen();

    expect(screen.framedImage(GIRL.key), 'girl marked').toBe(true);
    expect(screen.field(NAME_LABEL).value, 'name').toBe(NAME);
  });

  it('opens with the defaults and still saves the answers when the storage refuses to be read (AC4)', () => {
    const blocked = new ReadBlockedStorage();
    vi.stubGlobal('localStorage', blocked);

    const first = openScreen();

    expectFirstLaunch(first);
    first.tapImage(BOY.key);
    first.tapText(READY);
    expect(first.starts, 'the ready button does not work with unanswered rows').toEqual([]);

    const readable = new DeviceStorage();
    for (const [key, value] of blocked.items) {
      readable.setItem(key, value);
    }
    vi.stubGlobal('localStorage', readable);
    const screen = openScreen();

    expect(screen.framedImage(BOY.key), 'boy saved and marked').toBe(true);
  });

  it('frames the saved gender, floor and pet while both persons wear the saved kimono and belt (TECH-114 bug 2 AC2)', () => {
    for (const { gender, floor, pet } of [
      { gender: 'girl', floor: 1, pet: 'cat' },
      { gender: 'boy', floor: 3, pet: 'dog' },
      { gender: 'girl', floor: 5, pet: 'rabbit' },
      { gender: 'boy', floor: 2, pet: 'none' },
    ]) {
      storage.setItem(STORAGE_KEY, JSON.stringify({ gender, floor, pet, kimono: 'blue', belt: 'grey-white', age: AGE }));

      const screen = openScreen();

      expect(screen.shownTints(GIRL_GI.key), 'blue kimono of the girl').toEqual([blueTint()]);
      expect(screen.shownTints(BOY_GI.key), 'blue kimono of the boy').toEqual([blueTint()]);
      expect(screen.shownTints(WORN_BELT_GREY_WHITE.key), 'grey-white belt of both').toHaveLength(2);
      expect(screen.framedImage(GIRL.key), 'girl marked').toBe(gender === 'girl');
      expect(screen.framedImage(BOY.key), 'boy marked').toBe(gender === 'boy');
      expect(screen.framedFloor(floor), `floor ${floor} marked`).toBe(true);
      expect(screen.framedImage(PET_CAT.key), 'cat marked').toBe(pet === 'cat');
      expect(screen.framedImage(PET_DOG.key), 'dog marked').toBe(pet === 'dog');
      expect(screen.framedImage(PET_RABBIT.key), 'rabbit marked').toBe(pet === 'rabbit');
      expect(screen.framedText(NONE_MARK, petNone(screen)), '"no pet" marked').toBe(pet === 'none');
      expect(screen.frameCount(), 'one mark in each of the five rows of choices').toBe(5);
    }
  });
});

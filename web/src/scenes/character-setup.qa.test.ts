import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BELT_WHITE, BOY, GIRL, KIMONO, PET_CAT, PET_DOG } from '../assets';
import { KIMONO_COLORS } from '../character';
import { CharacterSetupScene } from './character-setup';
import { clockStripHeight } from './clock-place';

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
const REGISTRY_KEY = 'character';
const TRAINING_KEY = 'training';
const NAME = 'Аня';
const PET_NAME = 'Мурка';
const AGE = 7;
const AGE_MARK_MIN = '3';
const AGE_MARK_MAX = '50';
const NONE_MARK = 'Ø';
// the screen speaks Georgian on a first launch
const NAME_LABEL = 'რა გქვია?';
const PET_NAME_LABEL = 'რა ჰქვია შენს ცხოველს?';
const READY = 'მზადაა';
const COLUMN_WIDTH = 720;
const COLUMN_HEIGHT = 1280;
const PLACE_TOLERANCE = 0.5;
const DESKTOP: WindowSize = { width: 1280, height: 720 };
const PHONE: WindowSize = { width: 390, height: 844 };
const PHONE_ROTATED: WindowSize = { width: 844, height: 390 };
const SMALL_PHONE: WindowSize = { width: 320, height: 568 };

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
type DomShown = { x: number; y: number; scale: number; visible: boolean; field: Field; self: unknown };
type Column = { x: number; y: number; scale: number; members: Set<unknown> };
type Placed = { x: number; y: number; scale: number };
type WindowSize = { width: number; height: number };
type FakeScreen = {
  registry: Map<string, unknown>;
  starts: string[];
  tapImage: (texture: string, tint?: number) => void;
  tapText: (text: string, near?: { y: number }) => void;
  tapFloor: (floor: number) => void;
  tapAge: (age: number) => void;
  type: (label: string, value: string) => void;
  imageY: (texture: string) => number;
  field: (label: string) => Field;
  resize: (size: WindowSize) => void;
  column: () => Placed;
  fieldsOnScreen: () => Placed[];
  fieldShown: (label: string) => boolean;
  labelShown: (label: string) => boolean;
  shownFrames: (texture: string) => number;
};

function startScreen(size: WindowSize = { width: WINDOW_WIDTH, height: WINDOW_HEIGHT }): FakeScreen {
  const shown: Shown[] = [];
  const shownItems = new Map<unknown, Shown>();
  const domElements: DomShown[] = [];
  const containers: Column[] = [];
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
    shownItems.set(self, item);
    return self;
  };

  const add = {
    container: (x: number, y: number) => {
      const state: Column = { x, y, scale: 1, members: new Set() };
      containers.push(state);
      const container = {
        add: (items: unknown) => {
          for (const member of Array.isArray(items) ? items : [items]) {
            state.members.add(member);
          }
          return container;
        },
        setPosition: (newX: number, newY: number) => {
          state.x = newX;
          state.y = newY;
          return container;
        },
        setScale: (scale: number) => {
          state.scale = scale;
          return container;
        },
      };
      return container;
    },
    rectangle: (x: number, y: number, width: number, height: number) => track('rectangle', { x, y, width, height }),
    circle: (x: number, y: number, radius: number) => track('circle', { x, y, width: 2 * radius, height: 2 * radius }),
    image: (x: number, y: number, texture: string) => track('image', { x, y, texture }),
    text: (x: number, y: number, text: string) => track('text', { x, y, text }),
    dom: (x: number, y: number, node: Field) => {
      const element: DomShown = { x, y, scale: 1, visible: true, field: node, self: undefined };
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
        setScale: (scale: number) => {
          element.scale = scale;
          return self;
        },
      };
      element.self = self;
      return self;
    },
  };

  const listeners: { event: string; fn: Handler }[] = [];
  const evented = {
    on: (event: string, fn: Handler) => listeners.push({ event, fn }),
    once: (event: string, fn: Handler) => listeners.push({ event, fn }),
    off: () => undefined,
  };

  const windowScale = { width: size.width, height: size.height, ...evented };

  const scene = new CharacterSetupScene();
  Object.assign(scene, {
    add,
    load: { svg: () => undefined, image: () => undefined },
    scale: windowScale,
    events: evented,
    input: evented,
    tweens: { add: () => undefined, killTweensOf: () => undefined },
    registry: { set: (key: string, value: unknown) => registry.set(key, value), get: (key: string) => registry.get(key) },
    scene: { start: (key: string) => starts.push(key) },
  });
  scene.preload();
  scene.create();

  const tapAt = (x: number, y: number): void => {
    const hits = shown.filter(
      (s) => s.interactive && s.visible && Math.abs(x - s.x) <= s.width / 2 && Math.abs(y - s.y) <= s.height / 2,
    );
    const top = hits[hits.length - 1];
    expect(top, `something answers a tap at (${x}, ${y})`).toBeDefined();
    for (const handler of top?.handlers.filter((h) => h.event === 'pointerdown') ?? []) {
      handler.fn({ isDown: true }, x - (top?.x ?? 0) + (top?.width ?? 0) / 2, y - (top?.y ?? 0) + (top?.height ?? 0) / 2);
    }
  };

  const one = (items: Shown[], what: string): Shown => {
    const [item] = items;
    expect(item, what).toBeDefined();
    if (item === undefined) {
      throw new Error(`the screen does not show ${what}`);
    }
    return item;
  };

  const texts = (text: string): Shown[] => shown.filter((s) => s.kind === 'text' && s.text === text);
  const image = (texture: string, tint?: number): Shown =>
    one(
      shown.filter((s) => s.kind === 'image' && s.texture === texture && (tint === undefined || s.tint === tint)),
      `the picture ${texture}`,
    );

  // the column with the most members holds the screen; a member is drawn at the column position plus scale times its own
  const column = (): Column => {
    const [biggest] = [...containers].sort((a, b) => b.members.size - a.members.size);
    expect(biggest, 'the screen draws its rows in a column').toBeDefined();
    if (biggest === undefined) {
      throw new Error('the screen has no column');
    }
    return biggest;
  };
  const onScreen = (d: DomShown): Placed => {
    const c = column();
    return c.members.has(d.self) ? { x: c.x + c.scale * d.x, y: c.y + c.scale * d.y, scale: c.scale * d.scale } : { x: d.x, y: d.y, scale: d.scale };
  };
  const labelOnScreenY = (label: string): number => {
    const c = column();
    const text = one(texts(label), `the label ${label}`);
    return c.members.has([...shownItems].find(([, item]) => item === text)?.[0]) ? c.y + c.scale * text.y : text.y;
  };

  const domUnder = (label: string): DomShown => {
    const labelY = labelOnScreenY(label);
    const [nearest] = domElements.filter((d) => onScreen(d).y > labelY).sort((a, b) => onScreen(a).y - onScreen(b).y);
    expect(nearest, `a text field under ${label}`).toBeDefined();
    if (nearest === undefined) {
      throw new Error(`the screen has no text field under ${label}`);
    }
    return nearest;
  };
  const fieldUnder = (label: string): Field => domUnder(label).field;

  return {
    registry,
    starts,
    tapImage: (texture, tint) => {
      const target = image(texture, tint);
      tapAt(target.x, target.y);
    },
    tapText: (text, near) => {
      const candidates = texts(text).sort((a, b) => Math.abs(a.y - (near?.y ?? a.y)) - Math.abs(b.y - (near?.y ?? b.y)));
      const target = one(candidates, `the text ${text}`);
      tapAt(target.x, target.y);
    },
    tapFloor: (floor) => {
      const floorX = one(texts('1'), 'floor 1').x;
      const target = one(
        texts(String(floor)).filter((t) => t.x === floorX),
        `floor ${floor}`,
      );
      tapAt(target.x, target.y);
    },
    tapAge: (age) => {
      const max = one(texts(AGE_MARK_MAX), 'the age mark 50');
      const min = one(
        texts(AGE_MARK_MIN).filter((t) => t.y === max.y),
        'the age mark 3',
      );
      const control = one(
        shown.filter((s) => s.interactive && s.x - s.width / 2 <= min.x && s.x + s.width / 2 >= max.x),
        'the age picker',
      );
      tapAt(min.x + ((max.x - min.x) * (age - 3)) / (50 - 3), control.y);
    },
    type: (label, value) => {
      const field = fieldUnder(label);
      field.value = value;
      field.fire('input');
    },
    imageY: (texture) => image(texture).y,
    field: (label) => fieldUnder(label),
    resize: (next) => {
      windowScale.width = next.width;
      windowScale.height = next.height;
      for (const listener of listeners.filter((l) => l.event === 'resize')) {
        listener.fn({ width: next.width, height: next.height });
      }
    },
    column: () => {
      const { x, y, scale } = column();
      return { x, y, scale };
    },
    fieldsOnScreen: () => domElements.map(onScreen),
    fieldShown: (label) => domUnder(label).visible,
    labelShown: (label) => one(texts(label), `the label ${label}`).visible,
    shownFrames: (texture) => {
      const picture = image(texture);
      return shown.filter(
        (s) =>
          s.kind === 'rectangle' &&
          !s.interactive &&
          s.visible &&
          s.x === picture.x &&
          s.y === picture.y &&
          s.width > picture.width &&
          s.height > picture.height,
      ).length;
    },
  };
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

function blueTint(): number {
  const blue = KIMONO_COLORS.find((c) => c.key === 'blue');
  if (blue === undefined) {
    throw new Error('the kimono colors have no blue');
  }
  return blue.hex;
}

// the rows a new player still has to answer by hand: the other rows have a default answer
function answerRowsWithoutDefault(screen: FakeScreen): void {
  screen.tapImage(GIRL.key);
  screen.type(NAME_LABEL, NAME);
  screen.tapImage(PET_CAT.key);
  screen.type(PET_NAME_LABEL, PET_NAME);
}

function answerEveryRowExceptKimono(screen: FakeScreen): void {
  screen.tapImage(GIRL.key);
  screen.type(NAME_LABEL, NAME);
  screen.tapAge(AGE);
  screen.tapImage(BELT_WHITE.key);
  screen.tapFloor(3);
  screen.tapImage(PET_CAT.key);
  screen.type(PET_NAME_LABEL, PET_NAME);
}

describe('CharacterSetupScene the ready button', () => {
  beforeEach(() => {
    vi.stubGlobal('document', { createElement: () => inputElement() });
    // a device that keeps nothing, so every screen opens as on a first launch
    vi.stubGlobal('localStorage', undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps the answered character in the game registry and opens the training screen', () => {
    const screen = startScreen();
    answerEveryRowExceptKimono(screen);
    screen.tapImage(KIMONO.key, blueTint());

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

  it('refuses the ready button while the chosen pet has no name, then opens the training screen once the pet name is typed', () => {
    const screen = startScreen();
    screen.tapImage(GIRL.key);
    screen.type(NAME_LABEL, NAME);
    screen.tapAge(AGE);
    screen.tapImage(BELT_WHITE.key);
    screen.tapFloor(3);
    screen.tapImage(PET_CAT.key);
    screen.tapImage(KIMONO.key, blueTint());

    screen.tapText(READY);

    expect(screen.registry.has(REGISTRY_KEY), 'no character is kept without the pet name').toBe(false);
    expect(screen.starts, 'the screen does not change without the pet name').toEqual([]);

    screen.type(PET_NAME_LABEL, PET_NAME);
    screen.tapText(READY);

    expect(screen.registry.get(REGISTRY_KEY)).toMatchObject({ pet: 'cat', petName: PET_NAME });
    expect(screen.starts, 'screen changes').toEqual([TRAINING_KEY]);
  });

  it('opens the training screen with the untouched defaults once gender, name and a named pet are answered (AC5)', () => {
    const screen = startScreen();
    answerRowsWithoutDefault(screen);

    screen.tapText(READY);

    expect(screen.registry.get(REGISTRY_KEY)).toStrictEqual({
      gender: 'girl',
      name: NAME,
      age: 8,
      belt: 'white',
      floor: 1,
      pet: 'cat',
      petName: PET_NAME,
      kimono: 'black',
    });
    expect(screen.starts).toEqual([TRAINING_KEY]);
  });

  it('needs no pet name after "no pet", and keeps an answer the player gave in place of a default (AC5)', () => {
    const screen = startScreen();
    screen.tapImage(BOY.key);
    screen.type(NAME_LABEL, NAME);
    screen.tapText(NONE_MARK, { y: screen.imageY(PET_CAT.key) });
    screen.tapFloor(5);

    screen.tapText(READY);

    expect(screen.registry.get(REGISTRY_KEY)).toStrictEqual({
      gender: 'boy',
      name: NAME,
      age: 8,
      belt: 'white',
      floor: 5,
      pet: 'none',
      kimono: 'black',
    });
    expect(screen.starts).toEqual([TRAINING_KEY]);
  });

  it('keeps nothing and stays on the screen while the gender has no answer, then works with the defaults after a tap on the girl (AC5)', () => {
    const screen = startScreen();
    screen.type(NAME_LABEL, NAME);
    screen.tapImage(PET_CAT.key);
    screen.type(PET_NAME_LABEL, PET_NAME);

    screen.tapText(READY);

    expect(screen.registry.has(REGISTRY_KEY), 'no character is kept').toBe(false);
    expect(screen.starts, 'the screen does not change').toEqual([]);

    screen.tapImage(GIRL.key);
    screen.tapText(READY);

    expect(screen.registry.get(REGISTRY_KEY), 'the character after a tap on the girl').toMatchObject({ gender: 'girl', age: 8, belt: 'white', floor: 1, kimono: 'black' });
    expect(screen.starts, 'the screen changes').toEqual([TRAINING_KEY]);
  });

  it('keeps the last of two taps in a row: boy, then girl gives a girl', () => {
    const screen = startScreen();
    screen.tapImage(BOY.key);
    answerEveryRowExceptKimono(screen);
    screen.tapImage(KIMONO.key, blueTint());

    screen.tapText(READY);

    expect(screen.registry.get(REGISTRY_KEY)).toMatchObject({ gender: 'girl' });
  });

  it('keeps no pet name when "no pet" is chosen after a named pet, and clears the pet name field', () => {
    const screen = startScreen();
    answerEveryRowExceptKimono(screen);
    screen.tapImage(KIMONO.key, blueTint());
    const petField = screen.field(PET_NAME_LABEL);

    screen.tapText(NONE_MARK, { y: screen.imageY(PET_CAT.key) });
    screen.tapText(READY);

    const character = screen.registry.get(REGISTRY_KEY);
    expect(character).toMatchObject({ pet: 'none', name: NAME });
    expect(typeof character === 'object' && character !== null && 'petName' in character, 'the kept character has no pet name').toBe(false);
    expect(petField.value, 'the pet name field is empty').toBe('');
  });
});

function expectColumnFits(screen: FakeScreen, size: WindowSize): void {
  const { x, y, scale } = screen.column();
  const width = COLUMN_WIDTH * scale;
  const height = COLUMN_HEIGHT * scale;
  const at = `window ${size.width}x${size.height}, column at (${x.toFixed(1)}, ${y.toFixed(1)}) scale ${scale.toFixed(3)}`;

  // the clock takes a strip at the top of the window
  const strip = clockStripHeight(size.width, size.height);

  expect(strip, `${at}: place for the clock`).toBeGreaterThan(0);
  expect(x, `${at}: left edge inside`).toBeGreaterThanOrEqual(-PLACE_TOLERANCE);
  expect(y, `${at}: top edge below the clock`).toBeGreaterThanOrEqual(strip - PLACE_TOLERANCE);
  expect(x + width, `${at}: right edge inside`).toBeLessThanOrEqual(size.width + PLACE_TOLERANCE);
  expect(y + height, `${at}: bottom edge inside`).toBeLessThanOrEqual(size.height + PLACE_TOLERANCE);
  expect(Math.abs(x - (size.width - x - width)), `${at}: centred across`).toBeLessThanOrEqual(PLACE_TOLERANCE);
  expect(Math.abs(y - strip - (size.height - y - height)), `${at}: centred up and down below the clock`).toBeLessThanOrEqual(PLACE_TOLERANCE);
  expect(
    Math.min(Math.abs(width - size.width), Math.abs(height - (size.height - strip))),
    `${at}: the column fills the window below the clock across or up and down`,
  ).toBeLessThanOrEqual(PLACE_TOLERANCE);
}

function fieldsInColumn(screen: FakeScreen): Placed[] {
  const { x, y, scale } = screen.column();
  return screen.fieldsOnScreen().map((field) => ({ x: (field.x - x) / scale, y: (field.y - y) / scale, scale: field.scale / scale }));
}

function expectFieldsFollowColumn(screen: FakeScreen, size: WindowSize, before: readonly Placed[]): void {
  const after = fieldsInColumn(screen);
  expect(after.length, 'both name fields are on the screen').toBe(2);
  for (const [i, field] of after.entries()) {
    const at = `window ${size.width}x${size.height}, name field ${i + 1}`;
    expect(Math.abs(field.x - (before[i]?.x ?? Number.NaN)), `${at}: same place across in the column`).toBeLessThanOrEqual(PLACE_TOLERANCE);
    expect(Math.abs(field.y - (before[i]?.y ?? Number.NaN)), `${at}: same place up and down in the column`).toBeLessThanOrEqual(PLACE_TOLERANCE);
    expect(Math.abs(field.scale - 1), `${at}: scaled with the column`).toBeLessThanOrEqual(0.001);
  }
  for (const [i, field] of screen.fieldsOnScreen().entries()) {
    const at = `window ${size.width}x${size.height}, name field ${i + 1} at (${field.x.toFixed(1)}, ${field.y.toFixed(1)})`;
    expect(field.x >= 0 && field.x <= size.width && field.y >= 0 && field.y <= size.height, `${at}: inside the window`).toBe(true);
  }
}

describe('CharacterSetupScene layout in the window', () => {
  beforeEach(() => {
    vi.stubGlobal('document', { createElement: () => inputElement() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fits the whole column inside the window, centred and as big as the window allows, on phones and a desktop', () => {
    for (const size of [PHONE, PHONE_ROTATED, SMALL_PHONE, DESKTOP]) {
      expectColumnFits(startScreen(size), size);
    }
  });

  it('lays the column and both name fields out again after a resize to a phone and a rotation', () => {
    const screen = startScreen(DESKTOP);
    const fields = fieldsInColumn(screen);

    for (const size of [PHONE, PHONE_ROTATED, DESKTOP]) {
      screen.resize(size);

      expectColumnFits(screen, size);
      expectFieldsFollowColumn(screen, size, fields);
    }
  });
});

describe('CharacterSetupScene marks', () => {
  beforeEach(() => {
    vi.stubGlobal('document', { createElement: () => inputElement() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the pet name label and field only while a pet is chosen', () => {
    const screen = startScreen();

    expect(screen.labelShown(PET_NAME_LABEL), 'label at the start, no pet').toBe(false);
    expect(screen.fieldShown(PET_NAME_LABEL), 'field at the start, no pet').toBe(false);

    screen.tapImage(PET_CAT.key);

    expect(screen.labelShown(PET_NAME_LABEL), 'label with a cat').toBe(true);
    expect(screen.fieldShown(PET_NAME_LABEL), 'field with a cat').toBe(true);

    screen.tapText(NONE_MARK, { y: screen.imageY(PET_CAT.key) });

    expect(screen.labelShown(PET_NAME_LABEL), 'label after "no pet"').toBe(false);
    expect(screen.fieldShown(PET_NAME_LABEL), 'field after "no pet"').toBe(false);
  });

  it('marks only the last tapped choice of a row', () => {
    const screen = startScreen();

    expect(screen.shownFrames(GIRL.key) + screen.shownFrames(BOY.key), 'marks in row 1 before a tap').toBe(0);

    screen.tapImage(BOY.key);

    expect(screen.shownFrames(BOY.key), 'mark on the boy after a tap on him').toBe(1);
    expect(screen.shownFrames(GIRL.key), 'mark on the girl after a tap on the boy').toBe(0);

    screen.tapImage(GIRL.key);

    expect(screen.shownFrames(GIRL.key), 'mark on the girl after a tap on her').toBe(1);
    expect(screen.shownFrames(BOY.key), 'mark on the boy after a tap on the girl').toBe(0);

    screen.tapImage(PET_CAT.key);
    screen.tapImage(PET_DOG.key);

    expect(screen.shownFrames(PET_DOG.key), 'mark on the dog').toBe(1);
    expect(screen.shownFrames(PET_CAT.key), 'mark on the cat after a tap on the dog').toBe(0);
    expect(screen.shownFrames(GIRL.key), 'the mark of row 1 stays after taps in row 4').toBe(1);
  });
});

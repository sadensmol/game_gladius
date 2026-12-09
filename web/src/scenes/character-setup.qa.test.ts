import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BELT_WHITE, BOY, GIRL, KIMONO, PET_CAT } from '../assets';
import { KIMONO_COLORS } from '../character';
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
const REGISTRY_KEY = 'character';
const TITLE_KEY = 'title';
const NAME = 'Аня';
const PET_NAME = 'Мурка';
const AGE = 7;
const AGE_MARK_MIN = '3';
const AGE_MARK_MAX = '50';
const NONE_MARK = 'Ø';
const NAME_LABEL = 'Как зовут?';
const PET_NAME_LABEL = 'Как зовут питомца?';
const READY = 'Готово';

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
};

function startScreen(): FakeScreen {
  const shown: Shown[] = [];
  const domElements: { element: { x: number; y: number; visible: boolean }; field: Field }[] = [];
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
    return self;
  };

  const add = {
    container: () => {
      const container = { add: () => container, setPosition: () => container, setScale: () => container };
      return container;
    },
    rectangle: (x: number, y: number, width: number, height: number) => track('rectangle', { x, y, width, height }),
    circle: (x: number, y: number, radius: number) => track('circle', { x, y, width: 2 * radius, height: 2 * radius }),
    image: (x: number, y: number, texture: string) => track('image', { x, y, texture }),
    text: (x: number, y: number, text: string) => track('text', { x, y, text }),
    dom: (x: number, y: number, node: Field) => {
      const element = { x, y, visible: true };
      domElements.push({ element, field: node });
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

  const listeners: { event: string; fn: Handler }[] = [];
  const evented = {
    on: (event: string, fn: Handler) => listeners.push({ event, fn }),
    once: (event: string, fn: Handler) => listeners.push({ event, fn }),
    off: () => undefined,
  };

  const scene = new CharacterSetupScene();
  Object.assign(scene, {
    add,
    load: { svg: () => undefined, image: () => undefined },
    scale: { width: WINDOW_WIDTH, height: WINDOW_HEIGHT, ...evented },
    events: evented,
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

  const fieldUnder = (label: string): Field => {
    const labelY = one(texts(label), `the label ${label}`).y;
    const [nearest] = domElements.filter((d) => d.element.y > labelY).sort((a, b) => a.element.y - b.element.y);
    expect(nearest, `a text field under ${label}`).toBeDefined();
    if (nearest === undefined) {
      throw new Error(`the screen has no text field under ${label}`);
    }
    return nearest.field;
  };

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

function answerEveryRowExceptKimono(screen: FakeScreen): void {
  screen.tapImage(GIRL.key);
  screen.type(NAME_LABEL, NAME);
  screen.tapAge(AGE);
  screen.tapImage(BELT_WHITE.key);
  screen.tapFloor(3);
  screen.tapImage(PET_CAT.key);
  screen.type(PET_NAME_LABEL, PET_NAME);
}

describe('CharacterSetupScene "Готово"', () => {
  beforeEach(() => {
    vi.stubGlobal('document', { createElement: () => inputElement() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('keeps the answered character in the game registry and opens the title screen', () => {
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
    expect(screen.starts).toEqual([TITLE_KEY]);
  });

  it('keeps nothing and stays on the screen while one row has no answer', () => {
    const screen = startScreen();
    answerEveryRowExceptKimono(screen);

    screen.tapText(READY);

    expect(screen.registry.has(REGISTRY_KEY), 'no character is kept').toBe(false);
    expect(screen.starts, 'the screen does not change').toEqual([]);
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

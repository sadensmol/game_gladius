import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BELT_GREY_WHITE, GIRL, KIMONO, PET_CAT } from '../assets';
import { CharacterSetupScene } from './character-setup';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Input: {
    Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', POINTER_DOWN_OUTSIDE: 'pointerdownoutside', GAMEOBJECT_DOWN: 'gameobjectdown' },
  },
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
const PET_NAME = 'Мурка';
// the screen speaks Georgian on a first launch
const READY = 'მზადაა';
const BLUE = 0x1f4fb4;
const EMPTY_PLACE = { x: 20, y: 20 };
const AGE_LINE_LEFT_END = { x: 412, y: 400 };
const FLOOR_FOUR = '4';

type Handler = (...args: unknown[]) => unknown;
type Listener = { event: string; fn: Handler };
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
  handlers: Listener[];
};
type Place = { x: number; y: number };
type Field = { value: string; focus: () => void; blur: () => void; fire: (event: string) => void };
type FakeScreen = {
  registry: Map<string, unknown>;
  starts: string[];
  nameField: Field;
  petNameField: Field;
  tap: (place: Place) => void;
  tapEmptyPlace: () => void;
  tapField: (field: Field) => void;
  image: (texture: string, tint?: number) => Place;
  text: (text: string) => Place;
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

// the page: at most one field has the focus, and the on-screen keyboard is open exactly while one has it
class Page {
  readonly fields: Field[] = [];
  focused: Field | undefined;

  createElement(): Field & Record<string, unknown> {
    const handlers: Listener[] = [];
    const field: Field & Record<string, unknown> = {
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
      focus: () => {
        this.focused = field;
      },
      blur: () => {
        if (this.focused === field) {
          this.focused = undefined;
        }
      },
    };
    this.fields.push(field);
    return field;
  }

  get activeElement(): Field | undefined {
    return this.focused;
  }
}

function openScreen(page: Page): FakeScreen {
  const shown: Shown[] = [];
  const inputListeners: Listener[] = [];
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
            case 'setTint':
              return (tint: number) => {
                item.tint = tint;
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
      text: (x: number, y: number, text: string) => track('text', { x, y, text }),
      dom: () => dom,
    },
    load: { svg: () => undefined, image: () => undefined },
    scale: { width: WINDOW_WIDTH, height: WINDOW_HEIGHT, ...evented },
    events: evented,
    input: { ...evented, on: (event: string, fn: Handler) => inputListeners.push({ event, fn }) },
    tweens: { add: () => undefined, killTweensOf: () => undefined },
    registry: { set: (key: string, value: unknown) => registry.set(key, value), get: (key: string) => registry.get(key) },
    scene: { start: (key: string) => starts.push(key) },
  });
  scene.preload();
  scene.create();

  const [nameField, petNameField] = page.fields.slice(-2);
  if (nameField === undefined || petNameField === undefined) {
    throw new Error('the screen has no two name fields');
  }
  const emitInput = (event: string): void => {
    for (const listener of inputListeners.filter((l) => l.event === event)) {
      listener.fn({ isDown: true }, []);
    }
  };
  const hitsAt = ({ x, y }: Place): Shown[] =>
    shown.filter((s) => s.interactive && s.visible && Math.abs(x - s.x) <= s.width / 2 && Math.abs(y - s.y) <= s.height / 2);
  const place = (items: Shown[], what: string): Place => {
    const [item] = items;
    if (item === undefined) {
      throw new Error(`the screen does not show ${what}`);
    }
    return { x: item.x, y: item.y };
  };
  const tap = (at: Place): void => {
    const top = hitsAt(at).at(-1);
    for (const handler of top?.handlers.filter((h) => h.event === 'pointerdown') ?? []) {
      handler.fn({ isDown: true }, at.x - (top?.x ?? 0) + (top?.width ?? 0) / 2, at.y - (top?.y ?? 0) + (top?.height ?? 0) / 2);
    }
    emitInput('pointerdown');
    emitInput('pointerup');
  };

  return {
    registry,
    starts,
    nameField,
    petNameField,
    tap: (at) => {
      expect(hitsAt(at).length, `something answers a tap at (${at.x}, ${at.y})`).toBeGreaterThan(0);
      tap(at);
    },
    tapEmptyPlace: () => {
      expect(hitsAt(EMPTY_PLACE), 'nothing answers a tap at the empty place').toEqual([]);
      tap(EMPTY_PLACE);
    },
    // a touch that starts on a text field is outside the game picture for Phaser; the browser gives the field the focus
    tapField: (field) => {
      emitInput('pointerdownoutside');
      emitInput('pointerupoutside');
      field.focus();
    },
    image: (texture, tint) =>
      place(
        shown.filter((s) => s.kind === 'image' && s.texture === texture && (tint === undefined || s.tint === tint)),
        `the picture ${texture}`,
      ),
    text: (text) =>
      place(
        shown.filter((s) => s.kind === 'text' && s.text === text),
        `the text ${text}`,
      ),
  };
}

function typeInto(screen: FakeScreen, field: Field, value: string): void {
  screen.tapField(field);
  field.value = value;
  field.fire('input');
}

describe('CharacterSetupScene the on-screen keyboard', () => {
  let page: Page;
  let storage: DeviceStorage;

  const savedAnswers = (): unknown => JSON.parse(storage.getItem(STORAGE_KEY) ?? 'null');

  beforeEach(() => {
    page = new Page();
    storage = new DeviceStorage();
    vi.stubGlobal('document', page);
    vi.stubGlobal('localStorage', storage);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('closes on a tap on an empty place, from both name fields, and the typed texts stay (AC1)', () => {
    const screen = openScreen(page);
    screen.tap(screen.image(PET_CAT.key));

    typeInto(screen, screen.nameField, NAME);
    screen.tapEmptyPlace();

    expect(page.focused === undefined, 'closed after typing the name').toBe(true);

    typeInto(screen, screen.petNameField, PET_NAME);
    screen.tapEmptyPlace();

    expect(page.focused === undefined, 'closed after typing the pet name').toBe(true);
    expect(screen.nameField.value, 'name').toBe(NAME);
    expect(screen.petNameField.value, 'pet name').toBe(PET_NAME);
  });

  it('closes on a tap on each kind of choice and on the age line, and the tapped choice still works (AC1)', () => {
    const screen = openScreen(page);

    for (const [what, place, answer] of [
      ['the girl', screen.image(GIRL.key), { gender: 'girl' }],
      ['the age line', AGE_LINE_LEFT_END, { age: 3 }],
      ['the grey-white belt', screen.image(BELT_GREY_WHITE.key), { belt: 'grey-white' }],
      ['floor 4', screen.text(FLOOR_FOUR), { floor: 4 }],
      ['the cat', screen.image(PET_CAT.key), { pet: 'cat' }],
      ['the blue kimono', screen.image(KIMONO.key, BLUE), { kimono: 'blue' }],
    ] as const) {
      typeInto(screen, screen.nameField, NAME);

      screen.tap(place);

      expect(page.focused === undefined, `closed after a tap on ${what}`).toBe(true);
      expect(savedAnswers(), `the answer of ${what}`).toMatchObject({ ...answer, name: NAME });
      expect(screen.nameField.value, `name after a tap on ${what}`).toBe(NAME);
    }
  });

  it('closes on a tap on the ready button, also when the button refuses because a row has no answer (AC1)', () => {
    const screen = openScreen(page);
    screen.tap(screen.image(PET_CAT.key));
    typeInto(screen, screen.nameField, NAME);

    screen.tap(screen.text(READY));

    expect(screen.starts, 'the screen stays').toEqual([]);
    expect(screen.registry.has(REGISTRY_KEY), 'no character is kept').toBe(false);
    expect(page.focused === undefined, 'closed although the button refused').toBe(true);

    for (const place of [screen.image(GIRL.key), AGE_LINE_LEFT_END, screen.image(BELT_GREY_WHITE.key), screen.text(FLOOR_FOUR), screen.image(KIMONO.key, BLUE)]) {
      screen.tap(place);
    }
    typeInto(screen, screen.petNameField, PET_NAME);
    screen.tap(screen.text(READY));

    expect(screen.starts, 'the training screen opens').toEqual([TRAINING_KEY]);
    expect(page.focused === undefined, 'closed when the button worked').toBe(true);
  });

  it('stays open on a tap in a name field and takes the typed text, until the tap on the picture (AC2)', () => {
    const screen = openScreen(page);
    screen.tap(screen.image(PET_CAT.key));

    typeInto(screen, screen.nameField, NAME);

    expect(page.focused === screen.nameField, 'open for the name').toBe(true);

    typeInto(screen, screen.petNameField, PET_NAME);

    expect(page.focused === screen.petNameField, 'open for the pet name').toBe(true);
    expect(savedAnswers(), 'typed texts').toMatchObject({ name: NAME, petName: PET_NAME });

    screen.tap(screen.image(GIRL.key));

    expect(page.focused === undefined, 'closed by the tap on the girl').toBe(true);

    screen.tapField(screen.nameField);

    expect(page.focused === screen.nameField, 'open again for the name').toBe(true);
  });
});

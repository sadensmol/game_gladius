import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CharacterSetupScene } from './character-setup';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown', DESTROY: 'destroy' } },
  GameObjects: { Events: { DESTROY: 'destroy' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class {
    constructor(_config: unknown) {}
  },
}));

const LANGUAGE_KEY = 'gladius.language';
const DESKTOP = { width: 1280, height: 720 };
// the seven questions and the ready button, in the order of the screen
const GEORGIAN = [
  'რა გქვია?',
  'რამდენი წლის ხარ?',
  'რომელი ქამარი?',
  'რომელი სართული?',
  'რომელი ცხოველი?',
  'რომელი კიმონო?',
  'რა ჰქვია შენს ცხოველს?',
  'მზადაა',
];
const UKRAINIAN = ['Як звати?', 'Скільки років?', 'Який пояс?', 'Який поверх?', 'Яка тварина?', 'Яке кімоно?', 'Як звати улюбленця?', 'Готово'];
const ENGLISH = [
  'What is your name?',
  'How old are you?',
  'Which belt?',
  'Which floor?',
  'Which pet?',
  'Which kimono?',
  "What is your pet's name?",
  'Done',
];
const RUSSIAN = ['Как зовут?', 'Сколько лет?', 'Какой пояс?', 'Какой этаж?', 'Какое животное?', 'Какое кимоно?', 'Как зовут питомца?', 'Готово'];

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

// stands in for every Phaser object the screen may touch that this test does not check:
// any property is another stand-in, any call returns a new stand-in, and in arithmetic it is 0
function standIn(onCall: () => unknown = () => standIn(), own: Record<PropertyKey, unknown> = {}): unknown {
  const props = new Map<PropertyKey, unknown>(Object.entries(own));
  const self: unknown = new Proxy(function standInTarget() {}, {
    get: (_target, property) => {
      if (props.has(property)) {
        return props.get(property);
      }
      if (property === 'then') {
        return undefined;
      }
      if (property === Symbol.toPrimitive) {
        return (hint: string) => (hint === 'string' ? '' : 0);
      }
      if (property === Symbol.iterator) {
        return function* empty() {};
      }
      const child = standIn();
      props.set(property, child);
      return child;
    },
    set: (_target, property, value) => {
      props.set(property, value);
      return true;
    },
    apply: () => onCall(),
    construct: () => {
      const made = standIn();
      return typeof made === 'object' && made !== null ? made : {};
    },
  });
  return self;
}

function shownTexts(): string[] {
  const texts: (() => string)[] = [];
  const shownText = (text: unknown): unknown => {
    let value = Array.isArray(text) ? text.join('\n') : String(text ?? '');
    let self: unknown;
    self = standIn(() => self, {
      setText: (next: unknown) => {
        value = Array.isArray(next) ? next.join('\n') : String(next ?? '');
        return self;
      },
    });
    texts.push(() => value);
    return self;
  };
  const scene = new CharacterSetupScene();
  Object.assign(scene, {
    add: standIn(() => standIn(), { text: (_x: unknown, _y: unknown, text: unknown) => shownText(text) }),
    scale: standIn(() => standIn(), { width: DESKTOP.width, height: DESKTOP.height }),
    events: standIn(),
    registry: standIn(),
    load: standIn(),
    make: standIn(),
    input: standIn(),
    cameras: standIn(),
    scene: standIn(),
    time: standIn(),
    tweens: standIn(),
    textures: standIn(),
    sys: standIn(),
    game: standIn(),
    children: standIn(),
    sound: standIn(),
    cache: standIn(),
    data: standIn(),
  });
  scene.preload();
  scene.create();
  return texts.map((text) => text().trim());
}

function deviceWith(saved?: string): void {
  const storage = new DeviceStorage();
  if (saved !== undefined) {
    storage.setItem(LANGUAGE_KEY, saved);
  }
  vi.stubGlobal('localStorage', storage);
}

function expectShown(texts: readonly string[], expected: readonly string[]): void {
  expect(
    expected.filter((text) => !texts.includes(text)),
    `texts the screen does not show; it shows ${texts.join(' | ')}`,
  ).toEqual([]);
}

describe('CharacterSetupScene in the chosen language', () => {
  beforeEach(() => {
    vi.stubGlobal('document', standIn());
    vi.stubGlobal('window', standIn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows the seven questions and the ready button in Georgian on a first launch', () => {
    deviceWith();

    const texts = shownTexts();

    expectShown(texts, GEORGIAN);
    expect(
      texts.filter((text) => RUSSIAN.includes(text)),
      'no Russian text is left',
    ).toEqual([]);
  });

  it('shows the seven questions and the ready button in Ukrainian when Ukrainian is chosen', () => {
    deviceWith('uk');

    expectShown(shownTexts(), UKRAINIAN);
  });

  it('shows the seven questions and the ready button in English when English is chosen', () => {
    deviceWith('en');

    expectShown(shownTexts(), ENGLISH);
  });

  it('shows the screen in Georgian when the saved language is not one of the four', () => {
    deviceWith('fr');
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    expectShown(shownTexts(), GEORGIAN);
  });
});

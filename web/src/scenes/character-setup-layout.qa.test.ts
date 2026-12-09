import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CharacterSetupScene } from './character-setup';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown', DESTROY: 'destroy' } },
  GameObjects: { Events: { DESTROY: 'destroy' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Geom: {
    Rectangle: class {
      static Contains(): boolean {
        return false;
      }
      constructor(
        readonly x = 0,
        readonly y = 0,
        readonly width = 0,
        readonly height = 0,
      ) {}
    },
  },
  Scene: class {
    constructor(_config: unknown) {}
  },
}));

const DESKTOP = { width: 1280, height: 720 };
const PHONE = { width: 390, height: 844 };
// the screen speaks Georgian on a first launch
const ROW_LABELS = ['რა გქვია?', 'რამდენი წლის ხარ?', 'რომელი ქამარი?', 'რომელი სართული?', 'რომელი ცხოველი?', 'რომელი კიმონო?'];
const BLACK: readonly [number, number, number] = [0, 0, 0];
const RESIZE = 'resize';
const SHUTDOWN = 'shutdown';

type Handler = (...args: unknown[]) => unknown;
type Listener = { event: string; fn: Handler; context: unknown; once: boolean };
type ShownText = { text: () => string; color: () => unknown };
type FakeScene = {
  texts: ShownText[];
  errors: unknown[];
  listeners: (target: 'scale', event: string) => number;
  resize: (width: number, height: number) => void;
  shutdown: () => void;
};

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

function evented(listeners: Listener[]): Record<string, Handler> {
  const add = (once: boolean) => (event: unknown, fn: unknown, context?: unknown) => {
    if (typeof fn === 'function') {
      listeners.push({ event: String(event), fn: fn as Handler, context, once });
    }
  };
  const remove = (event: unknown, fn?: unknown) => {
    for (const listener of listeners.filter((l) => l.event === String(event) && (fn === undefined || l.fn === fn))) {
      listeners.splice(listeners.indexOf(listener), 1);
    }
  };
  return {
    on: add(false),
    addListener: add(false),
    once: add(true),
    off: remove,
    removeListener: remove,
    removeAllListeners: (event?: unknown) => {
      for (const listener of listeners.filter((l) => event === undefined || l.event === String(event))) {
        listeners.splice(listeners.indexOf(listener), 1);
      }
    },
  };
}

function emit(listeners: Listener[], event: string, ...args: unknown[]): void {
  for (const listener of listeners.filter((l) => l.event === event)) {
    if (listener.once) {
      listeners.splice(listeners.indexOf(listener), 1);
    }
    listener.fn.apply(listener.context, args);
  }
}

function colorOfStyle(style: unknown): unknown {
  if (typeof style !== 'object' || style === null) {
    return undefined;
  }
  if ('color' in style && style.color !== undefined) {
    return style.color;
  }
  return 'fill' in style ? style.fill : undefined;
}

function rgbOf(color: unknown): [number, number, number] | undefined {
  if (typeof color === 'number') {
    return [(color >> 16) & 0xff, (color >> 8) & 0xff, color & 0xff];
  }
  if (typeof color !== 'string') {
    return undefined;
  }
  const value = color.trim().toLowerCase().replace(/\s+/g, '');
  if (value === 'black') {
    return [0, 0, 0];
  }
  const rgb = /^rgba?\((\d+),(\d+),(\d+)(,[\d.]+)?\)$/.exec(value);
  if (rgb !== null) {
    return [Number(rgb[1]), Number(rgb[2]), Number(rgb[3])];
  }
  const hex = /^(?:#|0x)([0-9a-f]{3}|[0-9a-f]{6})$/.exec(value)?.[1];
  if (hex === undefined) {
    return undefined;
  }
  const digits = hex.length === 3 ? Array.from(hex, (d) => `${d}${d}`).join('') : hex;
  return [0, 2, 4].map((i) => Number.parseInt(digits.slice(i, i + 2), 16)) as [number, number, number];
}

function startScene(size: { width: number; height: number }): FakeScene {
  const texts: ShownText[] = [];
  const errors: unknown[] = [];
  const scaleListeners: Listener[] = [];
  const sceneListeners: Listener[] = [];
  const registry = new Map<string, unknown>();

  const guard = (run: () => void): void => {
    try {
      run();
    } catch (error) {
      errors.push(error);
    }
  };

  const shownText = (text: unknown, style: unknown): unknown => {
    let value = Array.isArray(text) ? text.join('\n') : String(text ?? '');
    let color = colorOfStyle(style);
    let self: unknown;
    const chain = (run: (...args: unknown[]) => void) => (...args: unknown[]) => {
      run(...args);
      return self;
    };
    self = standIn(() => self, {
      setText: chain((next) => {
        value = Array.isArray(next) ? next.join('\n') : String(next ?? '');
      }),
      setColor: chain((next) => {
        color = next;
      }),
      setFill: chain((next) => {
        color = next;
      }),
      setStyle: chain((next) => {
        color = colorOfStyle(next) ?? color;
      }),
    });
    texts.push({ text: () => value, color: () => color });
    return self;
  };

  const add = standIn(() => standIn(), {
    text: (_x: unknown, _y: unknown, text: unknown, style: unknown) => shownText(text, style),
  });

  const scene = new CharacterSetupScene();
  Object.assign(scene, {
    add,
    scale: standIn(() => standIn(), { width: size.width, height: size.height, ...evented(scaleListeners) }),
    events: standIn(() => standIn(), evented(sceneListeners)),
    registry: standIn(() => standIn(), {
      get: (key: string) => registry.get(key),
      set: (key: string, value: unknown) => registry.set(key, value),
      has: (key: string) => registry.has(key),
    }),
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
  guard(() => scene.preload());
  guard(() => scene.create());

  return {
    texts,
    errors,
    listeners: (_target, event) => scaleListeners.filter((l) => l.event === event).length,
    resize: (width, height) => {
      guard(() => emit(scaleListeners, RESIZE, { width, height }, { width, height }, { width, height }, DESKTOP.width, DESKTOP.height));
    },
    shutdown: () => {
      guard(() => emit(sceneListeners, SHUTDOWN));
    },
  };
}

describe('CharacterSetupScene texts and layout (AC11)', () => {
  beforeEach(() => {
    vi.stubGlobal('document', standIn());
    vi.stubGlobal('window', standIn());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('shows the row labels in Georgian, the language of a first launch, in black, and no text with Latin letters', () => {
    const fake = startScene(DESKTOP);

    expect(fake.errors, 'the screen draws without an error').toEqual([]);
    for (const label of ROW_LABELS) {
      const shown = fake.texts.filter((t) => t.text().trim() === label);
      expect(shown.length, `the label "${label}" is shown`).toBeGreaterThan(0);
      for (const text of shown) {
        expect(rgbOf(text.color()), `the color ${String(text.color())} of "${label}"`).toEqual(BLACK);
      }
    }
    for (const text of fake.texts) {
      expect(text.text(), 'a text of the screen has no Latin letters').not.toMatch(/[a-z]/i);
    }
  });

  it('lays itself out again on a resize to a phone window, and stops listening to resizes when it closes', () => {
    const fake = startScene(DESKTOP);

    expect(fake.listeners('scale', RESIZE), 'the screen listens to window resizes').toBeGreaterThan(0);

    fake.resize(PHONE.width, PHONE.height);
    fake.resize(PHONE.height, PHONE.width);

    expect(fake.errors, 'the screen lays out again without an error').toEqual([]);

    fake.shutdown();

    expect(fake.listeners('scale', RESIZE), 'no resize listener is left after the screen closes').toBe(0);
  });
});

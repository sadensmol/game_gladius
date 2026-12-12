import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const game = vi.hoisted(() => ({ configs: [] as unknown[], sceneKeys: new WeakMap<object, unknown>() }));

vi.mock('phaser', () => ({
  AUTO: 'phaser-auto',
  Scale: { RESIZE: 'scale-resize', Events: { RESIZE: 'resize' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Game: class {
    constructor(config: unknown) {
      game.configs.push(config);
    }
  },
  Scene: class {
    constructor(config: unknown) {
      game.sceneKeys.set(this, config);
    }
  },
}));

const INTRO_KEY = 'title';
const CHARACTER_SETUP_KEY = 'character-setup';
const TRAINING_KEY = 'training';
const WINDOW_WIDTH = 720;
const WINDOW_HEIGHT = 1280;
const TYPED_NAME = 'Аня';
const BUILD = 'game_gladius sha-abc1234';
const FRAME_MS = 10;
// longer than any greeting: the phrase and the pause before the next screen
const WAIT_AFTER_TAP_MS = 10_000;
const TAP_ROUNDS = 2;
const FIGHTER_KEY = 'bjj-fighter';
const LANGUAGE_KEY = 'gladius.language';
const LANGUAGE_CODES = ['ka', 'ru', 'uk', 'en'];

type Handler = (...args: unknown[]) => unknown;
type Tappable = { width: number; key: string; interactive: boolean; handlers: { event: string; fn: Handler; once: boolean }[] };
type Timer = { at: number; delay: number; loop: boolean; callback: Handler; removed: boolean };
type TextField = { value: string; fire: (event: string) => void };
type PlayableScene = { preload?: () => void; create?: () => void };
// lastKey: the picture to tap only after every other tappable item; openedBy: the picture whose tap opened a screen
type PlayOrder = { lastKey?: string; openedBy?: string };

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

function textField(): TextField & Record<string, unknown> {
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

// plays a screen like an impatient player: types a name into every field, then taps everything that answers a tap,
// in the order the screen drew it, and waits after each tap; returns the screens it asked to open
function playScreen(scene: PlayableScene, fields: readonly TextField[], order: PlayOrder = {}): string[] {
  const starts: string[] = [];
  const tappables: Tappable[] = [];
  const timers: Timer[] = [];
  let now = 0;

  const gameObject = (width: number, key = ''): unknown => {
    const item: Tappable = { width, key, interactive: false, handlers: [] };
    const self: unknown = new Proxy(
      {},
      {
        get: (_target, property) => {
          switch (property) {
            case 'setInteractive':
              return () => {
                item.interactive = true;
                tappables.push(item);
                return self;
              };
            case 'on':
            case 'once':
              return (event: string, fn: Handler) => {
                item.handlers.push({ event, fn, once: property === 'once' });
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

  const evented = { on: () => undefined, once: () => undefined, off: () => undefined };
  const addTimer = (delay: number, loop: boolean, callback: Handler) => {
    const timer: Timer = { at: now + delay, delay, loop, callback, removed: false };
    timers.push(timer);
    return { remove: () => (timer.removed = true), destroy: () => (timer.removed = true) };
  };

  Object.assign(scene, {
    add: {
      container: () => gameObject(0),
      rectangle: (_x: number, _y: number, width: number) => gameObject(width),
      circle: () => gameObject(0),
      image: (_x: number, _y: number, key: string) => gameObject(0, key),
      text: () => gameObject(0),
      dom: () => gameObject(0),
    },
    load: { image: () => undefined, svg: () => undefined, audio: () => undefined },
    scale: { width: WINDOW_WIDTH, height: WINDOW_HEIGHT, ...evented },
    events: evented,
    input: evented,
    tweens: { add: () => undefined, killTweensOf: () => undefined },
    cache: { audio: { exists: () => false } },
    sound: { play: () => true },
    time: {
      addEvent: (config: { delay: number; loop?: boolean; callback: Handler }) => addTimer(config.delay, config.loop === true, config.callback),
      delayedCall: (delay: number, callback: Handler) => addTimer(delay, false, callback),
    },
    registry: { set: () => undefined, get: () => undefined },
    scene: { start: (key: string) => starts.push(key) },
  });

  scene.preload?.();
  scene.create?.();

  const wait = (ms: number): void => {
    const end = now + ms;
    while (now < end && starts.length === 0) {
      now += FRAME_MS;
      for (const timer of timers.filter((t) => !t.removed && t.at <= now)) {
        timer.at += timer.delay;
        timer.removed = !timer.loop;
        timer.callback();
      }
    }
  };

  for (const field of fields) {
    field.value = TYPED_NAME;
    field.fire('input');
  }
  for (let round = 0; round < TAP_ROUNDS && starts.length === 0; round++) {
    const first = tappables.filter((t) => order.lastKey === undefined || t.key !== order.lastKey);
    const last = tappables.filter((t) => order.lastKey !== undefined && t.key === order.lastKey);
    for (const item of [...first, ...last]) {
      if (starts.length > 0) {
        break;
      }
      for (const handler of item.handlers.filter((h) => h.event === 'pointerdown')) {
        if (handler.once) {
          item.handlers.splice(item.handlers.indexOf(handler), 1);
        }
        handler.fn({ isDown: true }, item.width / 2, 0);
      }
      wait(WAIT_AFTER_TAP_MS);
      if (starts.length > 0) {
        order.openedBy = item.key;
      }
    }
  }
  return starts;
}

async function registeredScenes(): Promise<{ key: unknown; scene: PlayableScene }[]> {
  return (await registeredScreens()).map((screen) => {
    if (typeof screen !== 'function') {
      throw new Error('a registered screen is not a scene class');
    }
    const scene: unknown = Reflect.construct(screen, []);
    if (typeof scene !== 'object' || scene === null) {
      throw new Error('a registered screen builds no scene');
    }
    return { key: game.sceneKeys.get(scene), scene };
  });
}

async function registeredScreens(): Promise<unknown[]> {
  await import('./main');
  expect(game.configs, 'main.ts starts one game').toHaveLength(1);
  const config = game.configs[0];
  const scenes = typeof config === 'object' && config !== null && 'scene' in config ? config.scene : undefined;
  expect(Array.isArray(scenes), 'the game gets a list of screens').toBe(true);
  return Array.isArray(scenes) ? scenes : [];
}

describe('screen flow', () => {
  let fields: TextField[] = [];

  beforeEach(() => {
    fields = [];
    vi.stubGlobal('document', {
      documentElement: { lang: 'en' },
      title: '',
      createElement: () => {
        const field = textField();
        fields.push(field);
        return field;
      },
    });
    vi.stubGlobal('localStorage', new DeviceStorage());
    vi.stubGlobal('fetch', async () => new Response(`${BUILD}\n`));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('goes intro → character setup → training, each screen opening the next registered one and none leading back', async () => {
    const screens = (await registeredScreens()).map((screen) => {
      if (typeof screen !== 'function') {
        throw new Error('a registered screen is not a scene class');
      }
      const scene: unknown = Reflect.construct(screen, []);
      if (typeof scene !== 'object' || scene === null) {
        throw new Error('a registered screen builds no scene');
      }
      return { key: game.sceneKeys.get(scene), scene };
    });
    const keys = screens.map((s) => s.key);

    const visited: unknown[] = [];
    let index = 0;
    for (let step = 0; step < screens.length; step++) {
      const screen = screens[index];
      if (screen === undefined) {
        break;
      }
      visited.push(screen.key);
      fields = [];
      const opened = playScreen(screen.scene, fields);
      if (opened.length === 0) {
        break;
      }
      expect(opened, `screen ${String(screen.key)} opens one screen`).toHaveLength(1);
      const next = keys.indexOf(opened[0]);
      expect(next, `screen ${String(screen.key)} opens ${String(opened[0])}, a screen after it in ${keys.join(' → ')}`).toBeGreaterThan(index);
      index = next;
    }

    expect(keys, 'registered screens').toEqual([INTRO_KEY, CHARACTER_SETUP_KEY, TRAINING_KEY, 'game-settings']);
    expect(visited, 'screens a player goes through').toEqual([INTRO_KEY, CHARACTER_SETUP_KEY, TRAINING_KEY]);
  });

  it('goes intro → character setup → training after the player taps every language button before the fighter, and a language tap opens no screen', async () => {
    const storage = new DeviceStorage();
    vi.stubGlobal('localStorage', storage);
    const screens = await registeredScenes();
    const [intro, setup, training] = screens;
    expect(screens.map((s) => s.key), 'registered screens').toEqual([INTRO_KEY, CHARACTER_SETUP_KEY, TRAINING_KEY, 'game-settings']);

    const introOrder: PlayOrder = { lastKey: FIGHTER_KEY };
    const fromIntro = intro === undefined ? [] : playScreen(intro.scene, [], introOrder);

    expect(LANGUAGE_CODES, 'the intro screen saved a tapped language').toContain(storage.getItem(LANGUAGE_KEY));
    expect(fromIntro, 'the intro screen opens only the character setup screen').toEqual([CHARACTER_SETUP_KEY]);
    expect(introOrder.openedBy, 'the tap that opened the character setup screen').toBe(FIGHTER_KEY);
    fields = [];
    expect(setup === undefined ? [] : playScreen(setup.scene, fields), 'the character setup screen opens the training screen').toEqual([TRAINING_KEY]);
    expect(training === undefined ? [] : playScreen(training.scene, []), 'the training screen leads nowhere').toEqual([]);
  });
});

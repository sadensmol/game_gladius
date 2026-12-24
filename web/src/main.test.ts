import EventEmitter from 'eventemitter3';
import { build } from 'vite';
import { afterEach, beforeEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { KNOCK } from './assets';
import { BACKGROUND_MUSIC, GAME_AUDIO_KEY, GameAudio, LOCATION_SOUNDS } from './game-audio';
import type { BootstrapSeed } from './meet/gameplay';
import { MEETING_KEY, type GameSession } from './meet/meeting';
import { CharacterSetupScene } from './scenes/character-setup';
import { ClockScene } from './scenes/clock';
import { GameSettingsScene } from './scenes/game-settings';
import { TitleScene } from './scenes/title';
import { TrainingScene } from './scenes/training';
import { decode } from './test-support/authority-harness';
import { MemoryStorage } from './test-support/storage';

const { default: BaseManager } = await vi.importActual<{ default: new (game: object) => EventEmitter & { sounds: any[] | null; locked: boolean; unlocked: boolean; context: any; add(key: string, config?: any): any; unlock(): void; destroy(): void } }>('../node_modules/phaser/src/sound/BaseSoundManager.js');
const { default: BaseVoice } = await vi.importActual<{ default: new (manager: any, key: string, config?: any) => any }>('../node_modules/phaser/src/sound/BaseSound.js');
const { default: WebManager } = await vi.importActual<{ default: { prototype: any } }>('../node_modules/phaser/src/sound/webaudio/WebAudioSoundManager.js');

const bootState = vi.hoisted(() => ({
  configs: [] as any[],
  pages: [] as { lang: unknown; title: unknown }[],
  sessionTypes: [] as unknown[],
  callbacks: undefined as undefined | { preBoot(game: unknown): void; postBoot(game: unknown): void },
  sceneKeys: new WeakMap<object, unknown>(),
}));

vi.mock('phaser', () => ({
  AUTO: 'phaser-auto',
  Scale: {
    NONE: 'scale-none',
    WIDTH_CONTROLS_HEIGHT: 'scale-width-controls-height',
    HEIGHT_CONTROLS_WIDTH: 'scale-height-controls-width',
    FIT: 'scale-fit',
    ENVELOP: 'scale-envelop',
    RESIZE: 'scale-resize',
    EXPAND: 'scale-expand',
    NO_CENTER: 'center-none',
    CENTER_BOTH: 'center-both',
    CENTER_HORIZONTALLY: 'center-horizontally',
    CENTER_VERTICALLY: 'center-vertically',
    Events: { RESIZE: 'resize' },
  },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Game: class {
    constructor(config: any) {
      bootState.configs.push(config);
      bootState.callbacks = config?.callbacks;
      const page: unknown = Reflect.get(globalThis, 'document');
      const root: unknown = typeof page === 'object' && page !== null ? Reflect.get(page, 'documentElement') : undefined;
      bootState.pages.push({
        lang: typeof root === 'object' && root !== null ? Reflect.get(root, 'lang') : undefined,
        title: typeof page === 'object' && page !== null ? Reflect.get(page, 'title') : undefined,
      });
      const browser: unknown = Reflect.get(globalThis, 'navigator');
      const session: unknown = typeof browser === 'object' && browser !== null ? Reflect.get(browser, 'audioSession') : undefined;
      bootState.sessionTypes.push(typeof session === 'object' && session !== null ? Reflect.get(session, 'type') : undefined);
    }
  },
  Scene: class {
    constructor(config?: unknown) {
      bootState.sceneKeys.set(this, config);
    }
  },
}));

describe('game entry bootstrap', () => {
  beforeEach(() => {
    vi.stubGlobal('document', { documentElement: { lang: 'en' }, title: 'Gladius — BJJ training' });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('starts Phaser in RESIZE mode on #game with white background, multi-touch, and exact scene order', async () => {
    vi.resetModules();
    const before = bootState.configs.length;
    await import('./main');
    const config = bootState.configs[before];
    expect(config.scale?.mode).toBe('scale-resize');
    expect(config.scale?.parent ?? config.parent).toBe('game');
    expect(String(config.backgroundColor).toLowerCase()).toMatch(/^(#fff|#ffffff|white)$/);
    expect(config.scene.map((c: { name: string }) => c.name)).toEqual([TitleScene.name, CharacterSetupScene.name, TrainingScene.name, GameSettingsScene.name]);
    expect(config.input?.activePointers).toBeGreaterThanOrEqual(2);
  });

  it('applies saved language, requests Safari playback audio role, and mounts ClockScene in postBoot', async () => {
    const storage = new MemoryStorage();
    storage.setItem('gladius.language', 'uk');
    vi.stubGlobal('localStorage', storage);
    const page = { documentElement: { lang: 'en' }, title: 'Gladius — BJJ training' };
    vi.stubGlobal('document', page);
    vi.stubGlobal('navigator', { audioSession: { type: 'auto' } });
    vi.resetModules();
    const beforePages = bootState.pages.length;
    const beforeSessions = bootState.sessionTypes.length;
    const beforeConfigs = bootState.configs.length;

    await import('./main');

    expect(bootState.pages.slice(beforePages)).toEqual([{ lang: 'uk', title: 'Gladius — тренування BJJ' }]);
    expect(bootState.sessionTypes.slice(beforeSessions)).toEqual(['playback']);
    const postBoot = bootState.configs[beforeConfigs]?.callbacks?.postBoot;
    expect(postBoot).toBeTypeOf('function');
    const added: unknown[][] = [];
    postBoot({
      scene: { add: (...args: unknown[]) => added.push(args) },
      sound: { on: vi.fn(), off: vi.fn() },
      cache: { audio: { exists: () => false } },
      registry: { set: vi.fn() },
      events: { once: vi.fn() },
    });
    expect(added.map(([k, cls, auto]) => [k, (cls as { name: string }).name, auto])).toEqual([['clock', ClockScene.name, true]]);
  });
});

// TECH-114 bug 2 regression: every SVG drawing must inline as base64 in the entry chunk so offline screens never miss art
describe('the built game bundle', () => {
  const SVG_ASSETS: Record<string, string> = import.meta.glob('./assets/images/*.svg', { query: '?url', import: 'default', eager: true });
  let fileNames: readonly string[] = [];
  let startCode = '';

  beforeAll(async () => {
    const results = [await build({ logLevel: 'silent', build: { write: false } })].flat();
    const files = results.flatMap((result) => ('output' in result ? result.output : []));
    fileNames = files.map((file) => file.fileName);
    startCode = files.map((file) => (file.type === 'chunk' && !file.isDynamicEntry ? file.code : '')).join('\n');
  }, 60_000);

  it('inlines all SVG drawings as base64 data URLs and emits only the logo PNG as an image asset', () => {
    const bundled = new Set([...startCode.matchAll(/data:image\/svg\+xml;base64,([A-Za-z0-9+/]+=*)/g)].map(([, encoded]) => encoded));
    expect(Object.keys(SVG_ASSETS).length).toBeGreaterThan(0);
    expect(bundled.size).toBeGreaterThanOrEqual(new Set(Object.values(SVG_ASSETS)).size);
    const pictureFiles = fileNames.filter((name) => /\.(svg|png|jpe?g|gif|webp|avif)$/.test(name));
    expect(pictureFiles.filter((name) => !/gladius-logo-[^/]*\.png$/.test(name))).toEqual([]);
    expect(pictureFiles).toHaveLength(1);
  });
});

describe('game lifecycle', () => {
const TEST_SEED: BootstrapSeed = {
  soloTimeMs: 480_000,
  profile: { gender: 'girl', age: 8, kimono: 'black', belt: 'white', homeStop: 'varketili', floor: 1 },
  inventory: { slots: [undefined, undefined, undefined, undefined] },
};

type Config = { loop?: boolean; volume?: number };
type Voice = EventEmitter & {
  key: string; isPlaying: boolean; pendingRemove: boolean;
  play(config?: Config): boolean; destroy(): void;
};
type Manager = EventEmitter & {
  sounds: Voice[] | null; locked: boolean; unlocked: boolean;
  context: SyntheticContext | null;
  add(key: string, config?: Config): Voice;
  unlock(): void; destroy(): void;
};
class ListenerTarget extends EventTarget {
  private readonly registrations: { type: string; callback: EventListenerOrEventListenerObject; capture: boolean }[] = [];

  override addEventListener(type: string, callback: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions): void {
    super.addEventListener(type, callback, options);
    const capture = typeof options === 'boolean' ? options : options?.capture === true;
    if (callback !== null && !this.registrations.some((r) => r.type === type && r.callback === callback && r.capture === capture)) {
      this.registrations.push({ type, callback, capture });
    }
  }

  override removeEventListener(type: string, callback: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions): void {
    super.removeEventListener(type, callback, options);
    const capture = typeof options === 'boolean' ? options : options?.capture === true;
    const index = this.registrations.findIndex((r) => r.type === type && r.callback === callback && r.capture === capture);
    if (index !== -1) this.registrations.splice(index, 1);
  }

  get listenerCount(): number { return this.registrations.length; }

  queued(type: string): (() => void)[] {
    return this.registrations.filter((r) => r.type === type).map(({ callback }) => () => {
      const event = new Event(type);
      if (typeof callback === 'function') callback.call(this, event);
      else callback.handleEvent(event);
    });
  }
}

class GesturePage extends ListenerTarget {
  readonly body = new ListenerTarget();
  readonly documentElement = { lang: '' };
  title = '';

  gesture(type: string): void {
    // Recovery captures on document before Phaser's body listener receives the same gesture.
    this.dispatchEvent(new Event(type));
    this.body.dispatchEvent(new Event(type));
  }
}

class SyntheticContext extends EventTarget {
  state = 'suspended';
  allowed = false;
  defer = false;
  readonly pending: { resolve(): void; reject(): void }[] = [];
  readonly resume = vi.fn((): Promise<void> => {
    if (this.state === 'closed') return Promise.reject(new DOMException('Context closed', 'InvalidStateError'));
    if (this.defer) {
      return new Promise<void>((resolve, reject) => this.pending.push({
        resolve: () => { if (this.state !== 'closed') this.state = 'running'; resolve(); },
        reject: () => reject(new DOMException('Gesture refused', 'NotAllowedError')),
      }));
    }
    if (!this.allowed) return Promise.reject(new DOMException('Gesture refused', 'NotAllowedError'));
    this.state = 'running';
    this.dispatchEvent(new Event('statechange'));
    return Promise.resolve();
  });
  readonly close = vi.fn(async () => { this.state = 'closed'; });
}

class BrowserManager extends BaseManager {
  override unlock(): void { WebManager.prototype.unlock.call(this); }
  override destroy(): void { WebManager.prototype.destroy.call(this); }
}

function gameRig() {
  const game = {
    events: new EventEmitter(), config: { audio: {} },
    cache: { json: new Map(), audio: { exists: () => true } },
    registry: new Map<string, unknown>(), scene: { add: vi.fn() }, sound: undefined as unknown as Manager,
  };
  const sound = new BrowserManager(game);
  const context = new SyntheticContext();
  Object.assign(sound, {
    context, locked: true,
    masterVolumeNode: { disconnect: vi.fn() }, masterMuteNode: { disconnect: vi.fn() },
  });
  game.sound = sound;
  const voices: Voice[] = [];
  sound.add = (key, config) => {
    const voice = new BaseVoice(sound, key, config);
    voices.push(voice);
    sound.sounds?.push(voice);
    return voice;
  };
  sound.unlock();
  const rig = { game, sound, context, voices, step: () => game.events.emit('prestep', 16, 16) };
  return rig;
}

async function start(rig: ReturnType<typeof gameRig>): Promise<{ audio: GameAudio; meeting: GameSession }> {
  rigs.push(rig);
  vi.resetModules();
  const { GameAudio: CurrentAudio } = await import('./game-audio');
  await import('./main');
  expect(bootState.callbacks, 'actual main supplies both lifetime callbacks').toBeDefined();
  bootState.callbacks?.preBoot(rig.game);
  bootState.callbacks?.postBoot(rig.game);
  const audio = rig.game.registry.get(GAME_AUDIO_KEY);
  expect(audio).toBeInstanceOf(CurrentAudio);
  return { audio: audio as GameAudio, meeting: rig.game.registry.get(MEETING_KEY) as GameSession };
}

class Socket extends ListenerTarget {
  static readonly OPEN = 1;
  static readonly CLOSED = 3;
  static all: Socket[] = [];
  readyState = 0;
  readonly sent: Uint8Array[] = [];
  readonly close = vi.fn(() => { this.readyState = 2; });
  constructor(readonly address: string) { super(); Socket.all.push(this); }
  send(message: Uint8Array): void {
    expect(this.readyState, 'transport sends only on open sockets').toBe(Socket.OPEN);
    expect(message, 'game transport uses binary frames').toBeInstanceOf(Uint8Array);
    this.sent.push(Uint8Array.from(message));
  }
  open(): void { this.readyState = Socket.OPEN; this.dispatchEvent(new Event('open')); }
  drop(): void { this.readyState = Socket.CLOSED; this.dispatchEvent(new Event('close')); }
}

let page: GesturePage;
let rigs: ReturnType<typeof gameRig>[];
beforeEach(() => {
  rigs = [];
  page = new GesturePage();
  Socket.all = [];
  vi.stubGlobal('document', page);
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
});
afterEach(async () => {
  for (const rig of rigs) {
    if (rig.sound.sounds !== null) rig.game.events.emit('destroy');
  }
  await Promise.resolve();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('TECH-138 game-owned lifecycle review regressions', () => {
  it.each([
    ['touchstart', 'touchend'], ['mousedown', 'mouseup'],
  ])('B1 unlocks current loops after refused native %s and allowed %s', async (down, up) => {
    const rig = gameRig();
    const nativeRemoval = vi.spyOn(page.body, 'removeEventListener');
    const { audio } = await start(rig);
    audio.applySettings({ musicEnabled: true, sfxEnabled: true });
    audio.enterRoom('bedroom');
    audio.playEffect(KNOCK);
    page.gesture(down);
    await vi.waitFor(() => {
      expect(rig.context.resume).toHaveBeenCalled();
      expect(nativeRemoval.mock.calls.length, 'native refusal removes its five body handlers').toBeGreaterThanOrEqual(5);
      expect(rig.context.state).toBe('suspended');
    });
    audio.enterRoom('hall');
    rig.context.allowed = true;
    page.gesture(up);
    if (up === 'mouseup') page.gesture('click');
    await vi.waitFor(() => {
      rig.step();
      expect({ context: rig.context.state, locked: rig.sound.locked, playing: rig.voices.filter((v) => v.isPlaying).map((v) => v.key).sort() }).toEqual({
        context: 'running', locked: false, playing: [BACKGROUND_MUSIC.key, LOCATION_SOUNDS.hall.key].sort(),
      });
    }, { timeout: 300, interval: 10 });
    expect(rig.voices.map((v) => v.key).sort(), 'no discarded bedroom ambience or knock is replayed').toEqual([BACKGROUND_MUSIC.key, LOCATION_SOUNDS.hall.key].sort());
    page.gesture(up);
    rig.step();
    expect(rig.voices).toHaveLength(2);
  });

  it.each(['resolve', 'reject'] as const)('B5 releases locked game gestures and ignores pending resume %s after native destruction', async (settle) => {
    const rig = gameRig();
    rig.context.defer = true;
    await start(rig);
    page.gesture('touchend');
    expect(rig.context.pending.length).toBeGreaterThan(0);
    const unlocked = vi.fn();
    rig.sound.on('unlocked', unlocked);
    rig.game.events.emit('destroy');
    await vi.waitFor(() => {
      expect(rig.context.state).toBe('closed');
      expect(rig.sound.context).toBeNull();
    });
    expect.soft({ document: page.listenerCount, body: page.body.listenerCount }, 'destroy removes recovery and native gesture ownership immediately').toEqual({ document: 0, body: 0 });
    const resumesAtDestroy = rig.context.resume.mock.calls.length;
    for (const pending of rig.context.pending) pending[settle]();
    await Promise.allSettled(rig.context.resume.mock.results.map((result) => result.value));
    for (const gesture of ['touchend', 'pointerup', 'click', 'keydown']) page.gesture(gesture);
    await Promise.allSettled(rig.context.resume.mock.results.map((result) => result.value));
    expect.soft(rig.context.resume.mock.calls.length, 'retired document callbacks must not resume a closed context').toBe(resumesAtDestroy);
    expect.soft({ document: page.listenerCount, body: page.body.listenerCount }, 'late rejection must not rearm a destroyed manager').toEqual({ document: 0, body: 0 });
    expect(unlocked).not.toHaveBeenCalled();
    expect(rig.voices).toHaveLength(0);
  });

  it('B6 keeps settings departure reconnectable but closes the game socket and cancels queued batching on destruction', async () => {
    vi.stubGlobal('WebSocket', Socket);
    vi.stubGlobal('location', new URL('https://game.invalid/'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const rig = gameRig();
    const { meeting } = await start(rig);
    vi.useFakeTimers();
    const timeout = vi.spyOn(globalThis, 'setTimeout');
    meeting.initialize(TEST_SEED);
    meeting.start();
    const first = Socket.all[0] ?? expect.fail('managed initialize/start must create a socket');
    first.open();
    meeting.away();
    vi.advanceTimersByTime(100);
    expect(first.close, 'settings departure is not permanent disposal').not.toHaveBeenCalled();
    expect(decode(first.sent[0] ?? new Uint8Array(), 'Client')).toMatchObject({ version: 2, openGame: { create: { soloTimeMs: 480_000 } } });
    first.drop();
    vi.advanceTimersByTime(1000);
    expect(Socket.all, 'a live game can reconnect while settings is open').toHaveLength(2);
    const socket = Socket.all[1] ?? expect.fail('missing reconnect');
    socket.open();
    expect(vi.getTimerCount(), 'there is a pending silence/recovery timer').toBeGreaterThan(0);
    const queuedTurn = timeout.mock.calls.at(-1)?.[0];
    expect(queuedTurn).toBeTypeOf('function');
    const queuedClose = socket.queued('close');
    const sentAtDestroy = socket.sent.length;
    meeting.away();
    rig.game.events.emit('destroy');
    expect.soft(socket.close, 'main owns transport disposal').toHaveBeenCalledOnce();
    expect.soft(socket.listenerCount, 'retired transport callbacks are detached').toBe(0);
    expect.soft(vi.getTimerCount(), 'transport timers are cancelled').toBe(0);
    if (typeof queuedTurn === 'function') queuedTurn();
    for (const callback of queuedClose) callback();
    vi.advanceTimersByTime(31_000);
    expect.soft(socket.sent, 'queued turn must not send after game destruction').toHaveLength(sentAtDestroy);
    expect(Socket.all, 'queued close cannot resurrect the retired meeting').toHaveLength(2);
  });

  it('B6 cancels an already queued retry and ignores its callback after main destroys the game', async () => {
    vi.stubGlobal('WebSocket', Socket);
    vi.stubGlobal('location', new URL('https://game.invalid/'));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const rig = gameRig();
    const { meeting } = await start(rig);
    vi.useFakeTimers();
    const timeout = vi.spyOn(globalThis, 'setTimeout');
    meeting.initialize(TEST_SEED);
    meeting.start();
    const socket = Socket.all[0] ?? expect.fail('missing socket');
    socket.drop();
    expect(vi.getTimerCount()).toBe(1);
    const queuedRetry = timeout.mock.calls.at(-1)?.[0];
    expect(queuedRetry).toBeTypeOf('function');
    rig.game.events.emit('destroy');
    expect.soft(vi.getTimerCount(), 'destruction cancels the retry deadline').toBe(0);
    expect.soft(socket.listenerCount, 'failed socket releases all handlers').toBe(0);
    vi.advanceTimersByTime(31_000);
    if (typeof queuedRetry === 'function') queuedRetry();
    expect(Socket.all, 'even an already dequeued retry must be inert').toHaveLength(1);
    expect(vi.getTimerCount()).toBe(0);
  });
});
});

describe('screen flow', () => {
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
      graphics: () => gameObject(0),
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
    return { key: bootState.sceneKeys.get(scene), scene };
  });
}

async function registeredScreens(): Promise<unknown[]> {
  bootState.configs.length = 0;
  vi.resetModules();
  await import('./main');
  expect(bootState.configs, 'main.ts starts one game').toHaveLength(1);
  const config = bootState.configs[0];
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
      return { key: bootState.sceneKeys.get(scene), scene };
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
});

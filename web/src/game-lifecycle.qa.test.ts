import EventEmitter from 'eventemitter3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KNOCK } from './assets';
import { BACKGROUND_MUSIC, GAME_AUDIO_KEY, GameAudio, LOCATION_SOUNDS } from './game-audio';
import type { BootstrapSeed } from './meet/gameplay';
import { MEETING_KEY, type GameSession } from './meet/meeting';
import { decode } from './qa/tech-156/authority-codec';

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
const { default: BaseManager } = await vi.importActual<{ default: new (game: object) => Manager }>('../node_modules/phaser/src/sound/BaseSoundManager.js');
const { default: BaseVoice } = await vi.importActual<{ default: new (manager: Manager, key: string, config?: Config) => Voice }>('../node_modules/phaser/src/sound/BaseSound.js');
const { default: WebManager } = await vi.importActual<{ default: { prototype: Pick<Manager, 'unlock' | 'destroy'> } }>('../node_modules/phaser/src/sound/webaudio/WebAudioSoundManager.js');

// Only construction/rendering is replaced. Main's callbacks and Phaser's manager lifecycle run unchanged.
const boot = vi.hoisted(() => ({ callbacks: undefined as undefined | {
  preBoot(game: unknown): void; postBoot(game: unknown): void;
} }));
vi.mock('phaser', () => ({
  AUTO: 'auto', Scale: { RESIZE: 'resize', Events: { RESIZE: 'resize' } }, Scene: class {},
  Game: class {
    constructor(config: { callbacks: typeof boot.callbacks }) { boot.callbacks = config.callbacks; }
  },
}));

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
  expect(boot.callbacks, 'actual main supplies both lifetime callbacks').toBeDefined();
  boot.callbacks?.preBoot(rig.game);
  boot.callbacks?.postBoot(rig.game);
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

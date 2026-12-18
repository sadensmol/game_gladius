import { describe, expect, it, vi, afterEach, beforeEach } from 'vitest';
import { allowSoundInSilentMode, wakeAudio } from './audio';
import { KNOCK, TRAINER_START, BJJ_SPEECH, TRAINER_HELLO } from './assets';
import { BACKGROUND_MUSIC, GameAudio, LOCATION_SOUNDS, GAME_AUDIO_KEY } from './game-audio';
import { type RoomName } from './scenes/training';
import { GAME_CLOCK_KEY, GameClock } from './game-clock';
import { visitFixture } from './test-support/school-harness';
import EventEmitter from 'eventemitter3';
import type * as Phaser from 'phaser';

const audioBoot = vi.hoisted(() => ({ callbacks: undefined as undefined | { preBoot(game: unknown): void; postBoot(game: unknown): void } }));
vi.mock('phaser', () => ({
  AUTO: 'auto',
  Core: { Events: { BLUR: 'blur', DESTROY: 'destroy', FOCUS: 'focus', HIDDEN: 'hidden', VISIBLE: 'visible' } },
  Scale: { RESIZE: 'resize', Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown', DESTROY: 'destroy', SLEEP: 'sleep', WAKE: 'wake' } },
  Sound: { Events: { COMPLETE: 'complete', UNLOCKED: 'unlocked', MUTE: 'mute' } },
  Game: class { constructor(config: { callbacks?: typeof audioBoot.callbacks }) { audioBoot.callbacks = config?.callbacks; } },
  Scene: class { constructor(_config?: unknown) {} },
}));

const { default: BaseManager } = await vi.importActual<{ default: new (game: object) => EventEmitter & { sounds: any[] | null; locked: boolean; unlocked: boolean; context: any; add(key: string, config?: any): any; unlock(): void; destroy(): void; remove(sound: any): boolean } }>('../node_modules/phaser/src/sound/BaseSoundManager.js');
const { default: BaseVoice } = await vi.importActual<{ default: new (manager: any, key: string, config?: any) => any }>('../node_modules/phaser/src/sound/BaseSound.js');
const { default: WebManager } = await vi.importActual<{ default: { prototype: any } }>('../node_modules/phaser/src/sound/webaudio/WebAudioSoundManager.js');
const PhaserBaseSoundManager = BaseManager;
const PhaserBaseSound = BaseVoice;
const PhaserWebAudioSoundManager = WebManager;
const { default: WebVoice } = await vi.importActual<{ default: { prototype: any } }>('../node_modules/phaser/src/sound/webaudio/WebAudioSound.js');

describe('audio', () => {
const PLAYBACK = 'playback';
// Safari's audio session starts in the "auto" type, which Web Audio treats as "ambient"
const SAFARI_START_TYPE = 'auto';
const SESSION_TYPES = ['auto', 'playback', 'transient', 'transient-solo', 'ambient', 'play-and-record'];
const GESTURES = ['touchend', 'pointerup', 'click', 'keydown'] as const;

type ResumeOutcome = 'stays-asleep' | 'runs' | 'refused';

// as strict as an AudioContext: the state changes only when the resume promise settles
class FakeAudio {
  state: string;
  resumes = 0;

  constructor(
    state: string,
    private readonly outcomeOf: (resume: number) => ResumeOutcome,
  ) {
    this.state = state;
  }

  resume(): Promise<void> {
    this.resumes += 1;
    const outcome = this.outcomeOf(this.resumes);
    if (outcome === 'refused') {
      return Promise.reject(new DOMException('resume needs a user gesture', 'NotAllowedError'));
    }
    if (outcome === 'runs') {
      return Promise.resolve().then(() => {
        this.state = 'running';
      });
    }
    return Promise.resolve();
  }
}

type Registration = { type: string; listener: EventListenerOrEventListenerObject; capture: boolean };

// a real EventTarget that also counts the listeners still attached
class FakePage extends EventTarget {
  private readonly registrations: Registration[] = [];

  get listenerCount(): number {
    return this.registrations.length;
  }

  override addEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: AddEventListenerOptions | boolean): void {
    super.addEventListener(type, listener, options);
    if (listener === null) {
      return;
    }
    const capture = typeof options === 'boolean' ? options : (options?.capture ?? false);
    if (this.find(type, listener, capture) !== undefined) {
      return;
    }
    const registration = { type, listener, capture };
    this.registrations.push(registration);
    if (typeof options === 'object') {
      options.signal?.addEventListener('abort', () => this.forget(registration));
      if (options.once === true) {
        super.addEventListener(type, () => this.forget(registration), { once: true, capture });
      }
    }
  }

  override removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: EventListenerOptions | boolean): void {
    super.removeEventListener(type, listener, options);
    if (listener === null) {
      return;
    }
    const capture = typeof options === 'boolean' ? options : (options?.capture ?? false);
    const registration = this.find(type, listener, capture);
    if (registration !== undefined) {
      this.forget(registration);
    }
  }

  private find(type: string, listener: EventListenerOrEventListenerObject, capture: boolean): Registration | undefined {
    return this.registrations.find((r) => r.type === type && r.listener === listener && r.capture === capture);
  }

  private forget(registration: Registration): void {
    const index = this.registrations.indexOf(registration);
    if (index >= 0) {
      this.registrations.splice(index, 1);
    }
  }
}

// proving that nothing more happens needs a pause: every pending promise settles within it
async function settle(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 20));
}

describe('allowSoundInSilentMode', () => {
  it('asks the audio session for the playback type', () => {
    const page = { audioSession: { type: SAFARI_START_TYPE } };

    allowSoundInSilentMode(page);

    expect(page.audioSession.type).toBe(PLAYBACK);
  });

  it('sets the type on the page own audio session, whose type is an accessor that accepts only known types', () => {
    class AudioSession {
      #type = SAFARI_START_TYPE;

      get type(): string {
        return this.#type;
      }

      set type(value: string) {
        if (!SESSION_TYPES.includes(value)) {
          throw new TypeError(`unknown audio session type ${value}`);
        }
        this.#type = value;
      }
    }
    const session = new AudioSession();
    const page = { audioSession: session };

    allowSoundInSilentMode(page);

    expect(page.audioSession, 'the page keeps its own audio session').toBe(session);
    expect(session.type).toBe(PLAYBACK);
  });
});

describe('wakeAudio', () => {
  it('asks asleep audio to start right away', () => {
    const audio = new FakeAudio('suspended', () => 'stays-asleep');

    wakeAudio(audio, new FakePage());

    expect(audio.resumes).toBe(1);
  });

  it('asks interrupted audio to start right away, like asleep audio', () => {
    const audio = new FakeAudio('interrupted', () => 'stays-asleep');

    wakeAudio(audio, new FakePage());

    expect(audio.resumes).toBe(1);
  });

  for (const gesture of GESTURES) {
    it(`asks asleep audio to start again on a ${gesture}`, async () => {
      const audio = new FakeAudio('suspended', () => 'stays-asleep');
      const page = new FakePage();
      wakeAudio(audio, page);
      await settle();
      const before = audio.resumes;

      page.dispatchEvent(new Event(gesture));

      await vi.waitFor(() => {
        expect(audio.resumes - before, `resumes after a ${gesture}`).toBe(1);
      });
    });
  }

  it('keeps listening after a refused try and asks again on the next finger lift', async () => {
    const audio = new FakeAudio('suspended', () => 'refused');
    const page = new FakePage();
    wakeAudio(audio, page);
    await settle();

    page.dispatchEvent(new Event('touchend'));

    await vi.waitFor(() => {
      expect(audio.resumes, 'resumes after a refused try and a finger lift').toBe(2);
    });
  });

  it('tries on each later gesture until the audio runs, then stops listening and asks no more', async () => {
    const audio = new FakeAudio('suspended', (resume) => (resume < 3 ? 'stays-asleep' : 'runs'));
    const page = new FakePage();
    wakeAudio(audio, page);
    await settle();

    page.dispatchEvent(new Event('touchend'));
    await settle();
    page.dispatchEvent(new Event('keydown'));

    await vi.waitFor(() => {
      expect(audio.state, 'the audio runs').toBe('running');
      expect(page.listenerCount, 'listeners left on the page').toBe(0);
    });
    expect(audio.resumes, 'resumes until the audio runs').toBe(3);

    for (const gesture of GESTURES) {
      page.dispatchEvent(new Event(gesture));
    }
    await settle();

    expect(audio.resumes, 'resumes after the audio runs').toBe(3);
  });

  it('adds no second set of listeners when it is called again while the audio still sleeps', async () => {
    const audio = new FakeAudio('suspended', () => 'stays-asleep');
    const page = new FakePage();
    wakeAudio(audio, page);
    wakeAudio(audio, page);
    await settle();
    const before = audio.resumes;

    page.dispatchEvent(new Event('touchend'));
    await settle();

    expect(audio.resumes - before, 'resumes after one finger lift').toBe(1);
  });
});
});

describe('audio-recovery', () => {
type Manager = EventEmitter & { sounds: unknown[] | null; context: unknown; unlock(): void; destroy(): void };
const boot = audioBoot;


class Target extends EventTarget {
  private registrations: { type: string; listener: EventListenerOrEventListenerObject; capture: boolean }[] = [];
  get count(): number { return this.registrations.length; }
  override addEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions): void {
    super.addEventListener(type, listener, options);
    const capture = typeof options === 'boolean' ? options : options?.capture === true;
    if (listener !== null && !this.registrations.some((entry) => entry.type === type && entry.listener === listener && entry.capture === capture)) {
      this.registrations.push({ type, listener, capture });
    }
  }
  override removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions): void {
    super.removeEventListener(type, listener, options);
    const capture = typeof options === 'boolean' ? options : options?.capture === true;
    this.registrations = this.registrations.filter((entry) => entry.type !== type || entry.listener !== listener || entry.capture !== capture);
  }
}

class BrowserManager extends BaseManager {
  override unlock(): void { WebManager.prototype.unlock.call(this); }
  override destroy(): void { WebManager.prototype.destroy.call(this); }
}

afterEach(() => vi.unstubAllGlobals());

it('owns native boot registrations and removes them when destroyed before the first gesture', async () => {
  const page = Object.assign(new Target(), { body: new Target(), documentElement: { lang: '' }, title: '' });
  vi.stubGlobal('document', page);
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('location', undefined);
  vi.stubGlobal('WebSocket', undefined);
  vi.stubGlobal('localStorage', { getItem: () => null });
  const context = { state: 'suspended', resume: vi.fn(async () => { throw new DOMException('Refused', 'NotAllowedError'); }),
    close: vi.fn(async () => { context.state = 'closed'; }) };
  const game = {
    events: new EventEmitter(), config: { audio: {} }, cache: { json: new Map(), audio: { exists: () => false } },
    registry: new Map<string, unknown>(), scene: { add: vi.fn() }, sound: undefined as unknown as Manager,
  };
  const sound = new BrowserManager(game);
  Object.assign(sound, { context, locked: true, masterMuteNode: { disconnect: vi.fn() }, masterVolumeNode: { disconnect: vi.fn() } });
  game.sound = sound as unknown as Manager;
  game.events.once('boot', sound.unlock, sound);
  await import('./main');
  expect(boot.callbacks).toBeDefined();
  boot.callbacks?.preBoot(game);
  game.events.emit('boot');
  boot.callbacks?.postBoot(game);
  expect(page.count).toBeGreaterThan(0);
  expect(page.body.count).toBe(5);

  expect(() => game.events.emit('destroy')).not.toThrow();

  expect(page.count).toBe(0);
  expect(page.body.count).toBe(0);
  expect(game.events.listenerCount('boot')).toBe(0);
  expect(sound.sounds).toBeNull();
  await vi.waitFor(() => expect(sound.context).toBeNull());
});

it('releases a cancelled context registration and isolates a new owner from old promise completion', async () => {
  const page = new Target();
  const pending: (() => void)[] = [];
  const context = { state: 'suspended', resume: () => new Promise<void>((resolve) => pending.push(resolve)) };
  const first = wakeAudio(context, page);
  first.cancel();
  expect(page.count).toBe(0);
  const current = wakeAudio(context, page);
  expect(current).not.toBe(first);
  const registered = page.count;
  expect(registered).toBeGreaterThan(0);
  context.state = 'running';
  pending[0]?.();
  await Promise.resolve();
  await Promise.resolve();
  expect(page.count, 'an old completion cannot release the current owner').toBe(registered);
  pending[1]?.();
  await vi.waitFor(() => expect(page.count).toBe(0));
  current.cancel();
});
});

describe('game-audio', () => {
const ROOMS: readonly RoomName[] = [
  'bedroom', 'hall', 'kitchen', 'toilet', 'corridor', 'lift', 'ground', 'street', 'varketili',
  'firstTrain', 'stationSquare', 'passage', 'stationSquare2', 'secondTrain', 'technicalUniversity',
  'universityStreet', 'clubStreet', 'mcdonalds', 'club',
];
const ALL_ROOMS: readonly RoomName[] = [
  ...ROOMS,
  'samgori', 'isani', 'aragveli300', 'avlabari', 'libertySquare', 'rustaveli', 'marjanishvili', 'tsereteli',
  'varketiliStreet', 'varketiliSight', 'samgoriStreet', 'samgoriSight', 'isaniStreet', 'isaniSight',
  'aragveli300Street', 'aragveli300Sight', 'avlabariStreet', 'avlabariSight',
  'libertySquareStreet', 'libertySquareSight', 'rustaveliStreet', 'rustaveliSight',
  'marjanishviliStreet', 'marjanishviliSight', 'tsereteliStreet', 'tsereteliSight',
  'stationSquareStreet', 'stationSquareSight', 'firstTrainBack', 'secondTrainBack', 'school98', 'isaniShopping', 'varketiliShop',
];
const BOTH = { musicEnabled: true, sfxEnabled: true };

class Voice {
  isPlaying = false;
  loop = false;
  plays = 0;
  destroyed = false;
  constructor(readonly key: string, private readonly allowed: () => boolean) {}
  play(config?: { loop?: boolean }): boolean {
    expect(this.destroyed, 'a disposed sound cannot play').toBe(false);
    if (!this.allowed()) return false;
    this.isPlaying = true;
    this.loop = config?.loop ?? this.loop;
    this.plays += 1;
    return true;
  }
  stop(): this { this.isPlaying = false; return this; }
  destroy(): void { this.stop(); this.destroyed = true; }
  setLoop(loop: boolean): this { this.loop = loop; return this; }
  setVolume(): this { return this; }
  on(): this { return this; }
  once(): this { return this; }
  off(): this { return this; }
}

function audioRig(): {
  game: Pick<Phaser.Game, 'sound' | 'cache'>;
  voices: Voice[];
  playing: () => Voice[];
  available: Set<string>;
  permit: (allowed: boolean) => void;
} {
  const voices: Voice[] = [];
  const available = new Set([...Object.values(LOCATION_SOUNDS), BACKGROUND_MUSIC, KNOCK].map(({ key }) => key));
  let allowed = true;
  const sound = {
    locked: false,
    add: (key: string, config?: { loop?: boolean }) => {
      expect(available.has(key), `decoded audio ${key}`).toBe(true);
      const voice = new Voice(key, () => allowed);
      voice.loop = config?.loop ?? false;
      voices.push(voice);
      return voice;
    },
    remove: (voice: Voice) => voice.destroy(),
    on: () => sound,
    once: () => sound,
    off: () => sound,
    get mute(): boolean { return false; },
    set mute(_value: boolean) { expect.fail('channel switches must not mute the shared sound manager'); },
    stopAll: () => expect.fail('channel switches must not stop unrelated sounds'),
  };
  return {
    game: { sound, cache: { audio: { exists: (key: string) => available.has(key) } } } as unknown as Pick<Phaser.Game, 'sound' | 'cache'>,
    voices, available, playing: () => voices.filter((voice) => voice.isPlaying),
    permit: (value) => { allowed = value; },
  };
}

describe('TECH-138 game audio', () => {
  it('assigns all nineteen locations their own bundled ambience and a separate music track', () => {
    expect(Object.keys(LOCATION_SOUNDS).sort()).toEqual([...ALL_ROOMS].sort());
    const catalog = [...ALL_ROOMS.map((room) => LOCATION_SOUNDS[room]), BACKGROUND_MUSIC];
    for (const sound of catalog) {
      expect(sound.key, 'nonempty cache key').toMatch(/\S/);
      expect(sound.url, sound.key).toMatch(/\S/);
    }
    expect(new Set(catalog.map(({ key }) => key)).size).toBe(53);
    expect(new Set(catalog.map(({ url }) => url)).size).toBe(53);
  });

  it('plays music alone then ambience and effects alone with immediate independent switches', () => {
    const rig = audioRig();
    const audio = new GameAudio(rig.game);
    audio.applySettings({ musicEnabled: true, sfxEnabled: false });
    audio.enterRoom('kitchen');
    expect(rig.playing().map(({ key }) => key)).toEqual([BACKGROUND_MUSIC.key]);
    audio.playEffect(KNOCK);
    expect(rig.playing().map(({ key }) => key)).toEqual([BACKGROUND_MUSIC.key]);
    audio.applySettings({ musicEnabled: false, sfxEnabled: true });
    expect(rig.playing().map(({ key }) => key)).toEqual([LOCATION_SOUNDS.kitchen.key]);
    audio.playEffect(KNOCK);
    expect(rig.playing().map(({ key }) => key).sort()).toEqual([LOCATION_SOUNDS.kitchen.key, KNOCK.key].sort());
    audio.applySettings({ musicEnabled: true, sfxEnabled: false });
    expect(rig.playing().map(({ key }) => key)).toEqual([BACKGROUND_MUSIC.key]);
  });

  it('keeps one looping music voice through every room and repeated settings visits', () => {
    const rig = audioRig();
    const audio = new GameAudio(rig.game);
    audio.applySettings(BOTH);
    audio.enterRoom('bedroom');
    expect(rig.playing()).toHaveLength(2);
    const music = rig.playing().find(({ key }) => key === BACKGROUND_MUSIC.key);
    expect(music?.loop, 'music loops').toBe(true);
    for (const room of ROOMS) {
      audio.leaveRoom();
      expect(rig.playing()).toEqual([music]);
      audio.enterRoom(room);
      audio.enterRoom(room);
      audio.applySettings(BOTH);
      expect(rig.playing().map(({ key }) => key).sort()).toEqual([BACKGROUND_MUSIC.key, LOCATION_SOUNDS[room].key].sort());
      expect(rig.playing().every(({ loop }) => loop)).toBe(true);
    }
    expect(rig.voices.filter(({ key }) => key === BACKGROUND_MUSIC.key)).toEqual([music]);
    expect(music?.plays).toBe(1);
    audio.destroy();
    expect(rig.playing()).toEqual([]);
    expect(rig.voices.every(({ destroyed }) => destroyed)).toBe(true);
  });

  it('restores only current ambience after both channels were off without replaying speech', () => {
    const rig = audioRig();
    const audio = new GameAudio(rig.game);
    audio.applySettings({ musicEnabled: false, sfxEnabled: false });
    audio.enterRoom('firstTrain');
    audio.playEffect(KNOCK);
    audio.enterRoom('secondTrain');
    audio.applySettings({ musicEnabled: false, sfxEnabled: true });
    expect(rig.playing().map(({ key }) => key)).toEqual([LOCATION_SOUNDS.secondTrain.key]);
    audio.applySettings(BOTH);
    expect(rig.playing().map(({ key }) => key).sort()).toEqual([BACKGROUND_MUSIC.key, LOCATION_SOUNDS.secondTrain.key].sort());
    expect(rig.voices.filter(({ key }) => key === KNOCK.key)).toEqual([]);
  });

  it('continues with healthy audio when a location sound is missing from the cache', () => {
    const rig = audioRig();
    rig.available.delete(LOCATION_SOUNDS.bedroom.key);
    const audio = new GameAudio(rig.game);
    expect(() => { audio.applySettings(BOTH); audio.enterRoom('bedroom'); audio.leaveRoom(); }).not.toThrow();
    rig.available.add(BACKGROUND_MUSIC.key);
    rig.available.add(LOCATION_SOUNDS.hall.key);
    audio.enterRoom('hall');
    expect(rig.playing().map(({ key }) => key).sort()).toEqual([BACKGROUND_MUSIC.key, LOCATION_SOUNDS.hall.key].sort());
  });

  it('recovers after playback refusal without queuing effects from the old location', () => {
    const rig = audioRig();
    rig.permit(false);
    const audio = new GameAudio(rig.game);
    expect(() => { audio.applySettings(BOTH); audio.enterRoom('bedroom'); audio.playEffect(KNOCK); audio.leaveRoom(); }).not.toThrow();
    rig.permit(true);
    audio.enterRoom('club');
    expect(rig.playing().map(({ key }) => key).sort()).toEqual([BACKGROUND_MUSIC.key, LOCATION_SOUNDS.club.key].sort());
    expect(rig.playing().some(({ key }) => key === KNOCK.key)).toBe(false);
  });
});
});

describe('game-audio-lifecycle', () => {
type SoundConfig = { readonly loop?: boolean; readonly volume?: number };
type BufferSource = {
  onended: ((event: { target: BufferSource }) => void) | null;
  connect: () => void; stop: () => void; disconnect: () => void;
};
type Voice = EventEmitter & {
  key: string; isPlaying: boolean; pendingRemove: boolean; currentConfig: SoundConfig | null;
  source: BufferSource | null; hasEnded: boolean;
  play(config?: SoundConfig): boolean; destroy(): void; update(time: number, delta: number): void;
  stopAndRemoveBufferSource(): void; stopAndRemoveLoopBufferSource(): void;
};
type Manager = EventEmitter & {
  sounds: Voice[] | null; locked: boolean; unlocked: boolean;
  add(key: string, config?: SoundConfig): Voice;
  remove(voice: Voice): boolean; update(time: number, delta: number): void;
  destroy(): void; unlock(): void;
};
const BOTH = { musicEnabled: true, sfxEnabled: true };

const boot = audioBoot;


class GesturePage extends EventTarget {
  readonly body = new EventTarget();
  readonly documentElement = { lang: '' };
  title = '';
  gesture(): void {
    this.dispatchEvent(new Event('touchend'));
    this.body.dispatchEvent(new Event('touchend'));
  }
}

function audioGame(browserContext = false) {
  const events = new EventEmitter();
  const available = new Set([...Object.values(LOCATION_SOUNDS), BACKGROUND_MUSIC, KNOCK].map(({ key }) => key));
  const game = {
    events, cache: { json: new Map(), audio: { exists: (key: string) => available.has(key) } },
    registry: new Map<string, unknown>(), scene: { add: vi.fn() },
    sound: undefined as unknown as Manager,
  };
  const sound = new BaseManager(game);
  game.sound = sound as unknown as Manager;
  const voices: Voice[] = [];
  const context = Object.assign(new EventTarget(), {
    state: 'suspended', allowed: false,
    onstatechange: null as ((event: Event) => void) | null,
    resume: vi.fn(async () => {
      if (context.state === 'running') return;
      if (!context.allowed) throw new DOMException('Gesture refused', 'NotAllowedError');
      context.state = 'running';
      const event = new Event('statechange');
      context.dispatchEvent(event);
      context.onstatechange?.(event);
    }),
    createBufferSource: (): BufferSource => ({ onended: null, connect: () => undefined, stop: () => undefined, disconnect: () => undefined }),
  });
  if (browserContext) Object.assign(sound, { context, locked: true, unlock: WebManager.prototype.unlock });
  sound.add = (key: string, config?: any) => {
    expect(available.has(key), 'only decoded sounds can be added').toBe(true);
    const voice = new BaseVoice(sound, key, config);
    Object.assign(voice, {
      audioBuffer: { duration: 1 }, muteNode: {},
      update: WebVoice.prototype.update,
      stopAndRemoveBufferSource: WebVoice.prototype.stopAndRemoveBufferSource,
      stopAndRemoveLoopBufferSource: WebVoice.prototype.stopAndRemoveLoopBufferSource,
    });
    if (browserContext) voice.source = WebVoice.prototype.createBufferSource.call(voice);
    voices.push(voice);
    sound.sounds?.push(voice);
    return voice;
  };
  return {
    game, sound, context, voices,
    api: game as unknown as Pick<Phaser.Game, 'sound' | 'cache'>,
    step: () => events.emit('prestep', 16, 16),
    playing: () => voices.filter(({ isPlaying }) => isPlaying),
  };
}

let page: GesturePage;
beforeEach(() => {
  page = new GesturePage();
  vi.stubGlobal('document', page);
  vi.stubGlobal('navigator', {});
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null, setItem: () => undefined });
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('TECH-138 audio lifecycle regressions', () => {
  it('recovers current enabled loops after Phaser unlock refuses the first gesture without replaying old effects', async () => {
    const rig = audioGame(true);
    const removed = vi.spyOn(page.body, 'removeEventListener');
    rig.sound.unlock();
    const audio = new GameAudio(rig.api);
    audio.applySettings(BOTH);
    audio.enterRoom('bedroom');
    audio.playEffect(KNOCK);
    page.gesture();
    await vi.waitFor(() => {
      expect(removed).toHaveBeenCalledTimes(5);
      expect(rig.context.state).toBe('suspended');
    });
    audio.enterRoom('hall');
    rig.context.allowed = true;
    page.gesture();
    await vi.waitFor(() => {
      rig.step();
      expect({ context: rig.context.state, locked: rig.sound.locked, playing: rig.playing().map(({ key }) => key).sort() }).toEqual({
        context: 'running', locked: false, playing: [BACKGROUND_MUSIC.key, LOCATION_SOUNDS.hall.key].sort(),
      });
    }, { timeout: 300, interval: 10 });
    page.gesture();
    rig.step();
    expect(rig.playing().filter(({ key }) => key === KNOCK.key || key === LOCATION_SOUNDS.bedroom.key)).toEqual([]);
    expect(rig.voices.filter(({ key }) => key === BACKGROUND_MUSIC.key)).toHaveLength(1);
    expect(rig.voices.filter(({ key }) => key === LOCATION_SOUNDS.hall.key)).toHaveLength(1);
  });

  it('continues game teardown when Phaser destroys its sound manager before the postBoot audio listener', async () => {
    const rig = audioGame();
    await import('./main');
    expect(audioBoot.callbacks?.postBoot).toBeTypeOf('function');
    audioBoot.callbacks?.postBoot(rig.game);
    const audio = rig.game.registry.get(GAME_AUDIO_KEY);
    expect(audio).toBeInstanceOf(GameAudio);
    if (!(audio instanceof GameAudio)) return;
    audio.applySettings(BOTH);
    audio.enterRoom('bedroom');
    expect(rig.playing()).toHaveLength(2);
    audio.leaveRoom();
    expect(rig.playing().map(({ key }) => key)).toEqual([BACKGROUND_MUSIC.key]);
    const remainingGameCleanup = vi.fn();
    expect(() => {
      rig.game.events.emit('destroy');
      remainingGameCleanup();
    }).not.toThrow();
    expect(remainingGameCleanup).toHaveBeenCalledOnce();
    expect(rig.sound.sounds).toBeNull();
    expect(rig.voices.every(({ pendingRemove }) => pendingRemove)).toBe(true);
  });

  it('removes a naturally completed one-shot exactly once and keeps both loops until their own lifecycle ends', () => {
    const rig = audioGame(true);
    rig.context.state = 'running';
    rig.sound.locked = false;
    const audio = new GameAudio(rig.api);
    const remove = vi.spyOn(rig.sound, 'remove');
    audio.applySettings(BOTH);
    audio.enterRoom('bedroom');
    const loops = [...rig.playing()];
    expect(loops).toHaveLength(2);
    expect(loops.map(({ key }) => key).sort()).toEqual([BACKGROUND_MUSIC.key, LOCATION_SOUNDS.bedroom.key].sort());
    expect(loops.every(({ currentConfig }) => currentConfig?.loop === true)).toBe(true);
    audio.playEffect(KNOCK);
    const effect = rig.voices.find(({ key }) => key === KNOCK.key) ?? expect.fail('missing effect');
    const destroy = vi.spyOn(effect, 'destroy');
    const source = effect.source ?? expect.fail('missing buffer source');
    expect(effect.isPlaying).toBe(true);
    source.onended?.({ target: source });
    rig.step();
    expect(destroy).toHaveBeenCalledOnce();
    expect(effect.pendingRemove).toBe(true);
    expect(rig.sound.sounds).not.toContain(effect);
    expect(rig.playing()).toEqual(loops);
    source.onended?.({ target: source });
    rig.step();
    audio.applySettings({ musicEnabled: true, sfxEnabled: false });
    audio.enterRoom('hall');
    audio.applySettings(BOTH);
    audio.leaveRoom();
    audio.destroy();
    expect(remove.mock.calls.filter(([voice]) => voice === effect)).toHaveLength(1);
    expect(destroy).toHaveBeenCalledOnce();
    expect(rig.voices.filter(({ key }) => key === KNOCK.key)).toEqual([effect]);
    expect(rig.playing()).toEqual([]);
  });
});
});

describe('game-audio-settings', () => {
const BOTH = { musicEnabled: true, sfxEnabled: true };

class Voice extends EventEmitter {
  isPlaying = false;
  isPaused = false;
  pendingRemove = false;
  plays = 0;
  constructor(readonly key: string) { super(); }
  play(): boolean { this.isPlaying = true; this.plays += 1; return true; }
  pause(): void { this.isPaused = this.isPlaying; this.isPlaying = false; }
  resume(): void { this.isPlaying = this.isPaused; this.isPaused = false; }
  destroy(): void {
    if (this.pendingRemove) return;
    this.pendingRemove = true;
    this.isPlaying = false;
    this.isPaused = false;
    this.emit('destroy');
    this.removeAllListeners();
  }
}

function audioRig() {
  vi.stubGlobal('localStorage', { getItem: () => null });
  const voices: Voice[] = [];
  const remove = vi.fn((voice: Voice) => voice.destroy());
  const sound = Object.assign(new EventEmitter(), {
    locked: false,
    add: (key: string) => { const voice = new Voice(key); voices.push(voice); return voice; },
    remove,
  });
  const game = { sound, cache: { audio: { exists: () => true } } } as unknown as Pick<Phaser.Game, 'sound' | 'cache'>;
  const audio = new GameAudio(game);
  audio.applySettings(BOTH);
  audio.enterRoom('club');
  return { audio, voices, remove, playing: () => voices.filter((voice) => voice.isPlaying).map((voice) => voice.key).sort() };
}

afterEach(() => vi.unstubAllGlobals());

describe('owned speech across settings', () => {
  it('pauses owned speech without interrupting music and resumes the same voice without replay', () => {
    const rig = audioRig();
    const speech = rig.audio.playSpeech(TRAINER_START.en);
    expect(speech).toBeDefined();
    rig.audio.pauseRoom();
    expect(speech?.isPaused).toBe(true);
    expect(rig.playing()).toEqual([BACKGROUND_MUSIC.key]);
    rig.audio.resumeRoom('club');
    expect(rig.playing()).toEqual([BACKGROUND_MUSIC.key, LOCATION_SOUNDS.club.key, TRAINER_START.en.key].sort());
    expect(rig.voices.filter(({ key }) => key === TRAINER_START.en.key)).toHaveLength(1);
    expect(rig.voices.find(({ key }) => key === TRAINER_START.en.key)?.plays).toBe(1);
  });

  it('does not replay paused speech after sound effects were disabled in settings', () => {
    const rig = audioRig();
    const speech = rig.audio.playSpeech(TRAINER_START.en);
    rig.audio.pauseRoom();
    rig.audio.applySettings({ musicEnabled: true, sfxEnabled: false });
    expect(speech?.pendingRemove).toBe(true);
    rig.audio.applySettings(BOTH);
    rig.audio.resumeRoom('club');
    expect(rig.playing()).toEqual([BACKGROUND_MUSIC.key, LOCATION_SOUNDS.club.key].sort());
    expect(rig.voices.filter(({ key }) => key === TRAINER_START.en.key)).toHaveLength(1);
  });

  it('releases a speech handle destroyed by its lesson owner without another manager removal', () => {
    const rig = audioRig();
    const speech = rig.audio.playSpeech(TRAINER_START.en);
    expect(speech).toBeDefined();
    speech?.destroy();
    rig.audio.applySettings({ musicEnabled: true, sfxEnabled: false });
    rig.audio.leaveRoom();
    rig.audio.destroy();
    expect(rig.remove.mock.calls.filter(([voice]) => voice.key === TRAINER_START.en.key)).toHaveLength(0);
    expect(rig.playing()).toEqual([]);
  });
});
});

describe('school-audio-source', () => {
const PLAYER = { gender: 'girl', name: 'Nika', age: 30, belt: 'white', floor: 3, kimono: 'white', pet: 'none' } as const;
const SHARED = { epoch: '0123456789abcdef0123456789abcdef', sequence: 1, mode: 'shared', gameTimeMs: 800_000 } as const;

class Voice extends EventEmitter {
  isPlaying = false;
  isPaused = false;
  pendingRemove = false;
  elapsedMs = 0;
  constructor(readonly key: string) { super(); }
  readonly play = vi.fn(() => {
    if (this.pendingRemove) return false;
    this.elapsedMs = 0;
    this.isPlaying = true;
    this.isPaused = false;
    return true;
  });
  pause(): boolean {
    if (!this.isPlaying || this.pendingRemove) return false;
    this.isPlaying = false;
    this.isPaused = true;
    return true;
  }
  readonly resume = vi.fn(() => {
    if (!this.isPaused || this.pendingRemove) return false;
    this.isPlaying = true;
    this.isPaused = false;
    return true;
  });
  advance(ms: number): void { if (this.isPlaying) this.elapsedMs += ms; }
  destroy(): void {
    if (this.pendingRemove) return;
    this.pendingRemove = true;
    this.isPlaying = false;
    this.isPaused = false;
    this.emit('destroy');
    this.removeAllListeners();
  }
}

const cleanup: (() => void)[] = [];
function school() {
  const voices: Voice[] = [];
  const sound = Object.assign(new EventEmitter(), {
    locked: false,
    add: (key: string) => { const voice = new Voice(key); voices.push(voice); return voice; },
    remove: (voice: Voice) => { voice.destroy(); return true; },
  });
  const clock = new GameClock();
  clock.run(1_143_000);
  expect(clock.totalMs()).toBe(861_000);
  const audio = new GameAudio({ sound, cache: { audio: { exists: () => true } } } as unknown as Pick<Phaser.Game, 'sound' | 'cache'>);
  audio.applySettings({ musicEnabled: true, sfxEnabled: true });
  audio.enterRoom('school98');
  const registry = new Map<string, unknown>([[GAME_CLOCK_KEY, clock], [GAME_AUDIO_KEY, audio]]);
  const fixture = visitFixture({ area: 'classroomA', language: 'en', player: () => PLAYER, onStart: () => undefined }, registry);
  const lesson = fixture.visit;
  cleanup.push(() => { lesson.destroy(); audio.destroy(); });
  lesson.begin();
  fixture.click('Frame');
  fixture.click('Continue');
  const voice = voices.find(({ key }) => key === BJJ_SPEECH.en.watch.key) ?? expect.fail('school begins its actual Watch narration');
  const music = voices.find(({ key }) => key === BACKGROUND_MUSIC.key) ?? expect.fail('game owns continuous music');
  lesson.passTime(450);
  voice.advance(450);
  expect(lesson.state).toMatchObject({ phase: 'demonstrating', elapsedMs: 450 });
  expect(voice.play).toHaveBeenCalledOnce();
  return { clock, audio, lesson, voice, voices, music };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance'] });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
});
afterEach(() => {
  for (const dispose of cleanup.splice(0)) dispose();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('school narration pause ownership across clock sources', () => {
  it('resumes the same school narration and ordinary trainer speech after normal settings return', () => {
    const { clock, audio, lesson, voice, voices, music } = school();
    const trainer = audio.playSpeech(TRAINER_HELLO.en);
    expect(trainer).toBeDefined();
    clock.setPaused(true);
    lesson.pause();
    audio.pauseRoom();
    lesson.passTime(1_000);
    voice.advance(1_000);
    clock.run(3_000);
    expect(lesson.state).toMatchObject({ phase: 'demonstrating', elapsedMs: 450 });
    expect(voice.elapsedMs).toBe(450);
    expect(trainer?.isPaused).toBe(true);
    expect(clock.totalMs()).toBe(861_000);
    clock.setPaused(false);
    audio.resumeRoom('school98');
    lesson.resume();
    lesson.passTime(250);
    voice.advance(250);
    expect(lesson.state).toMatchObject({ phase: 'demonstrating', elapsedMs: 700 });
    expect(voice.elapsedMs).toBe(700);
    expect(voice.isPlaying).toBe(true);
    expect(voice.resume).toHaveBeenCalledOnce();
    expect(voice.play).toHaveBeenCalledOnce();
    expect(voices.filter(({ key }) => key === BJJ_SPEECH.en.watch.key)).toEqual([voice]);
    expect(trainer?.isPlaying).toBe(true);
    expect(music.isPlaying).toBe(true);
    expect(music.play).toHaveBeenCalledOnce();
  });

  it('keeps source-suspended narration paused on room wake and resumes the same voice and progress only at reopening', () => {
    const { clock, audio, lesson, voice, voices, music } = school();
    clock.setPaused(true);
    lesson.pause();
    audio.pauseRoom();
    clock.applySession(SHARED);
    expect(clock.worldTime()).toEqual({ totalMs: 800_000, elapsedMs: 381_000, mode: 'shared' });
    clock.setPaused(false);
    audio.resumeRoom('school98');
    lesson.resume();
    expect.soft(voice.isPaused, 'room wake must not override the school opening guard').toBe(true);
    expect.soft(voice.isPlaying, 'closed school narration must remain silent').toBe(false);
    expect.soft(voice.resume, 'only reopening may resume the lesson-owned handle').not.toHaveBeenCalled();
    lesson.passTime(1_000);
    voice.advance(1_000);
    vi.advanceTimersByTime(3_000);
    expect(lesson.state).toMatchObject({ phase: 'demonstrating', elapsedMs: 450 });
    expect.soft(voice.elapsedMs, 'narration must retain the same progress as the frozen demonstration').toBe(450);
    expect(clock.worldTime()).toEqual({ totalMs: 801_000, elapsedMs: 382_000, mode: 'shared' });
    expect(music.isPlaying).toBe(true);
    vi.advanceTimersByTime(177_000);
    clock.applySession({ ...SHARED, sequence: 2, gameTimeMs: 860_000 });
    lesson.passTime(0);
    expect(lesson.state).toMatchObject({ phase: 'demonstrating', elapsedMs: 450 });
    expect(voice.isPlaying).toBe(true);
    expect(voice.isPaused).toBe(false);
    expect(voice.resume).toHaveBeenCalledOnce();
    lesson.passTime(250);
    voice.advance(250);
    expect(lesson.state).toMatchObject({ phase: 'demonstrating', elapsedMs: 700 });
    expect.soft(voice.elapsedMs, 'reopening continues the retained narration instead of replaying or skipping it').toBe(700);
    expect(voice.play).toHaveBeenCalledOnce();
    expect(voices.filter(({ key }) => key === BJJ_SPEECH.en.watch.key)).toEqual([voice]);
    expect(music.play).toHaveBeenCalledOnce();
  });
});
});

describe('speech-pause-ownership', () => {
const ENABLED = { musicEnabled: true, sfxEnabled: true };

class Voice extends EventEmitter {
  isPlaying = false;
  isPaused = false;
  pendingRemove = false;
  constructor(readonly key: string) { super(); }
  readonly play = vi.fn(() => {
    if (this.pendingRemove) return false;
    this.isPlaying = true;
    this.isPaused = false;
    return true;
  });
  pause(): boolean {
    if (!this.isPlaying || this.pendingRemove) return false;
    this.isPlaying = false;
    this.isPaused = true;
    return true;
  }
  readonly resume = vi.fn(() => {
    if (!this.isPaused || this.pendingRemove) return false;
    this.isPlaying = true;
    this.isPaused = false;
    return true;
  });
  destroy(): void {
    if (this.pendingRemove) return;
    this.pendingRemove = true;
    this.isPlaying = false;
    this.isPaused = false;
    this.emit('destroy');
    this.removeAllListeners();
  }
}

const controllers: GameAudio[] = [];
function audioRig() {
  const voices: Voice[] = [];
  const sound = Object.assign(new EventEmitter(), {
    locked: false,
    add: (key: string) => { const voice = new Voice(key); voices.push(voice); return voice; },
    remove: (voice: Voice) => { voice.destroy(); return true; },
  });
  const audio = new GameAudio({ sound, cache: { audio: { exists: () => true } } } as unknown as Pick<Phaser.Game, 'sound' | 'cache'>);
  controllers.push(audio);
  audio.applySettings(ENABLED);
  audio.enterRoom('school98');
  const speech = audio.playSpeech(BJJ_SPEECH.en.watch) ?? expect.fail('a decoded lesson cue must play');
  const trainer = audio.playSpeech(TRAINER_HELLO.en) ?? expect.fail('ordinary trainer speech must play');
  const voice = voices.find(({ key }) => key === BJJ_SPEECH.en.watch.key) ?? expect.fail('retain the actual returned cue');
  const music = voices.find(({ key }) => key === BACKGROUND_MUSIC.key) ?? expect.fail('retain the music loop');
  expect(speech).toBe(voice);
  return { audio, speech, trainer, voice, music, voices };
}

beforeEach(() => { vi.stubGlobal('localStorage', { getItem: () => null }); });
afterEach(() => {
  for (const audio of controllers.splice(0)) audio.destroy();
  vi.unstubAllGlobals();
});

describe('per-handle speech pause ownership', () => {
  it.each(['owner-first', 'room-first'] as const)('waits for both pause reasons in %s acquisition and release order', (order) => {
    const { audio, speech, trainer, voice, music, voices } = audioRig();
    if (order === 'owner-first') {
      audio.pauseSpeech(speech);
      audio.pauseRoom();
    } else {
      audio.pauseRoom();
      audio.pauseSpeech(speech);
    }
    expect(voice.isPaused).toBe(true);
    expect(trainer.isPaused).toBe(true);
    if (order === 'owner-first') audio.resumeSpeech(speech);
    else audio.resumeRoom('school98');
    expect(voice.isPlaying, 'one released reason must not advance the retained cue').toBe(false);
    expect(voice.isPaused).toBe(true);
    expect(voice.resume).not.toHaveBeenCalled();
    expect(trainer.isPlaying, 'ordinary speech follows only room ownership').toBe(order === 'room-first');
    if (order === 'owner-first') audio.resumeRoom('school98');
    else audio.resumeSpeech(speech);
    expect(voice.isPlaying).toBe(true);
    expect(voice.isPaused).toBe(false);
    expect(trainer.isPlaying).toBe(true);
    expect(voice.resume).toHaveBeenCalledOnce();
    expect(voice.play).toHaveBeenCalledOnce();
    expect(voices.filter(({ key }) => key === BJJ_SPEECH.en.watch.key)).toEqual([voice]);
    expect(music.isPlaying).toBe(true);
    expect(music.play).toHaveBeenCalledOnce();
  });

  it.each(['sfx-off', 'room-exit', 'game-destroy'] as const)('cannot revive an owner-paused handle after %s', (retirement) => {
    const { audio, speech, voice, voices, music } = audioRig();
    audio.pauseSpeech(speech);
    audio.pauseRoom();
    if (retirement === 'sfx-off') {
      audio.applySettings({ musicEnabled: true, sfxEnabled: false });
      audio.applySettings(ENABLED);
    } else if (retirement === 'room-exit') audio.leaveRoom();
    else audio.destroy();
    expect(voice.pendingRemove).toBe(true);
    audio.resumeSpeech(speech);
    audio.resumeRoom('school98');
    audio.pauseSpeech(speech);
    audio.resumeSpeech(speech);
    expect(voice.isPlaying).toBe(false);
    expect(voice.isPaused).toBe(false);
    expect(voice.resume).not.toHaveBeenCalled();
    expect(voice.play).toHaveBeenCalledOnce();
    expect(voices.filter(({ key }) => key === BJJ_SPEECH.en.watch.key)).toEqual([voice]);
    expect(music.isPlaying).toBe(retirement !== 'game-destroy');
    expect(music.play).toHaveBeenCalledOnce();
  });
});
});

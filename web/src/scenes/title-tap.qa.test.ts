import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FIGHTER_BACK_ARM_UP, FIGHTER_FRONT_ARM_UP, TRAINER_WELCOME } from '../assets';
import { TitleScene } from './title';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Scene: class {
    constructor(_config: unknown) {}
  },
}));

const CANVAS_WIDTH = 1280;
const CANVAS_HEIGHT = 720;
const FIGHTER_KEY = 'bjj-fighter';
const FRONT_ARM_UP_KEY = 'bjj-fighter-front-arm-up';
const BACK_ARM_UP_KEY = 'bjj-fighter-back-arm-up';
// a first launch speaks Georgian
const WELCOME_KEY = 'trainer-welcome-ka';
const WELCOME_KEYS = ['trainer-welcome-ka', 'trainer-welcome-ru', 'trainer-welcome-uk', 'trainer-welcome-en'];
const WELCOME = TRAINER_WELCOME.ka;
const CHARACTER_SETUP_KEY = 'character-setup';
const LOGO_KEY = 'gladius-logo';
const TITLE = 'GLADIUS';
const SUBTITLE = 'BJJ ვარჯიში და სწავლება';
const BUILD = 'game_gladius sha-abc1234';
const FRAME_MS = 10;
const SWITCH_GRACE_MS = 1000;
const MIN_ARM_SWAPS = 4;
const IDLE_MS = 60_000;
// an SVG loaded without a raster size keeps the size of its 400x400 viewBox
const SVG_NATIVE_SIZE = 400;
const BITMAP_NATIVE_SIZE = 1000;
const PHRASE_MIN_MS = 1500;
const WAV_DATA_URL_SEPARATOR = ';base64,';

type SoundMode = 'working' | 'muted' | 'locked' | 'failed';
type TapTarget = 'fighter' | 'logo' | 'title' | 'subtitle' | 'version' | 'background';
type Handler = (...args: unknown[]) => unknown;
type Listener = { event: string; fn: Handler; context: unknown; once: boolean };
type Evented = {
  on: (event: string, fn: Handler, context?: unknown) => unknown;
  once: (event: string, fn: Handler, context?: unknown) => unknown;
  off: (event: string, fn?: Handler) => unknown;
  removeAllListeners: (event?: string) => unknown;
  emit: (event: string, ...args: unknown[]) => boolean;
};
type Loaded = { kind: 'image' | 'svg' | 'audio'; key: string; urls: unknown[]; config: unknown };
type Timer = { at: number; delay: number; repeatsLeft: number; callback: Handler; scope: unknown; args: unknown[]; removed: boolean };
type Shown = Evented & { interactive: boolean; x: number; y: number; width: number; height: number };
type FighterFrame = { at: number; texture: string; x: number; y: number; width: number; height: number };
type TextureChange = { at: number; key: string };

type FakeScene = {
  loaded: Loaded[];
  plays: string[];
  starts: { at: number; key: string }[];
  textureCalls: TextureChange[];
  fighterFrames: FighterFrame[];
  errors: unknown[];
  now: () => number;
  fighter: () => FighterFrame;
  hasText: (text: string) => boolean;
  tap: (target: TapTarget) => void;
  advance: (ms: number) => void;
  resize: (width: number, height: number) => void;
};

function withEvents<T extends object>(target: T): T & Evented {
  const listeners: Listener[] = [];
  const evented: T & Evented = Object.assign(target, {
    on: (event: string, fn: Handler, context?: unknown) => {
      listeners.push({ event, fn, context, once: false });
      return evented;
    },
    once: (event: string, fn: Handler, context?: unknown) => {
      listeners.push({ event, fn, context, once: true });
      return evented;
    },
    off: (event: string, fn?: Handler) => {
      for (const listener of listeners.filter((l) => l.event === event && (fn === undefined || l.fn === fn))) {
        listeners.splice(listeners.indexOf(listener), 1);
      }
      return evented;
    },
    removeAllListeners: (event?: string) => {
      for (const listener of listeners.filter((l) => event === undefined || l.event === event)) {
        listeners.splice(listeners.indexOf(listener), 1);
      }
      return evented;
    },
    emit: (event: string, ...args: unknown[]) => {
      const hits = listeners.filter((l) => l.event === event);
      for (const listener of hits) {
        if (listener.once) {
          listeners.splice(listeners.indexOf(listener), 1);
        }
        listener.fn.apply(listener.context, args);
      }
      return hits.length > 0;
    },
  });
  return evented;
}

// any method this test does not check returns the same object, so a chain of calls goes on
function withFallback<T extends object>(handle: T): T {
  const self: T = new Proxy(handle, {
    get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : () => self),
  });
  return self;
}

function startScene(mode: SoundMode): FakeScene {
  const loaded: Loaded[] = [];
  const plays: string[] = [];
  const starts: { at: number; key: string }[] = [];
  const textureCalls: TextureChange[] = [];
  const fighterFrames: FighterFrame[] = [];
  const errors: unknown[] = [];
  const timers: Timer[] = [];
  const shownImages: { key: string; shown: Shown; texture: () => string }[] = [];
  const shownTexts: { text: () => string; shown: Shown }[] = [];
  let now = 0;
  let shutdownPending = false;
  let stopped = false;

  const guard = (run: () => void): void => {
    try {
      run();
    } catch (error) {
      errors.push(error);
    }
  };

  const nativeSize = (key: string): { width: number; height: number } => {
    const load = loaded.find((l) => l.key === key);
    const config = load?.config;
    if (load?.kind === 'svg' && typeof config === 'object' && config !== null && 'width' in config && 'height' in config) {
      return { width: Number(config.width), height: Number(config.height) };
    }
    const size = load?.kind === 'svg' ? SVG_NATIVE_SIZE : BITMAP_NATIVE_SIZE;
    return { width: size, height: size };
  };

  const audioLoaded = (key: string): boolean => loaded.some((l) => l.kind === 'audio' && l.key === key);

  const playSound = (key: string): boolean => {
    if (mode === 'failed') {
      throw new Error(`Audio key "${key}" not found in cache`);
    }
    plays.push(key);
    return mode !== 'locked';
  };

  const addTimer = (config: { delay?: number; loop?: boolean; repeat?: number; callback?: Handler; callbackScope?: unknown; args?: unknown[] }) => {
    const delay = config.delay ?? 0;
    const repeatsLeft = config.loop === true || config.repeat === -1 ? Number.POSITIVE_INFINITY : (config.repeat ?? 0);
    if (repeatsLeft > 0 && delay <= 0) {
      throw new Error('TimerEvent infinite loop created via zero delay');
    }
    const timer: Timer = {
      at: now + delay,
      delay,
      repeatsLeft,
      callback: config.callback ?? (() => undefined),
      scope: config.callbackScope,
      args: config.args ?? [],
      removed: false,
    };
    timers.push(timer);
    const handle = {
      remove: () => {
        timer.removed = true;
      },
      destroy: () => {
        timer.removed = true;
      },
      paused: false,
      getProgress: () => 0,
    };
    return handle;
  };

  const scale = withEvents({ width: CANVAS_WIDTH, height: CANVAS_HEIGHT });
  const events = withEvents({});
  const input = withEvents({ enabled: true, setDefaultCursor: () => undefined });
  const sound = withEvents({
    mute: mode === 'muted',
    locked: mode === 'locked',
    play: (key: string) => playSound(key),
    add: (key: string) => {
      if (mode === 'failed') {
        throw new Error(`Audio key "${key}" not found in cache`);
      }
      return withEvents({
        key,
        isPlaying: false,
        play: () => playSound(key),
        stop: () => true,
        destroy: () => undefined,
      });
    },
    stopAll: () => undefined,
  });

  const makeShown = (x: number, y: number, size: () => { width: number; height: number }) => {
    let scaleX = 1;
    let scaleY = 1;
    const shown: Shown = withEvents({
      interactive: false,
      x,
      y,
      get width(): number {
        return scaleX * size().width;
      },
      get height(): number {
        return scaleY * size().height;
      },
    });
    const setDisplaySize = (width: number, height: number) => {
      scaleX = width / size().width;
      scaleY = height / size().height;
      return shown;
    };
    const setScale = (x: number, y?: number) => {
      scaleX = x;
      scaleY = y ?? x;
      return shown;
    };
    return { shown, setDisplaySize, setScale };
  };

  const add = {
    rectangle: (x: number, y: number) => {
      const { shown } = makeShown(x, y, () => ({ width: 0, height: 0 }));
      return withFallback(shown);
    },
    image: (x: number, y: number, key: string) => {
      let texture = key;
      const { shown, setDisplaySize, setScale } = makeShown(x, y, () => nativeSize(texture));
      const isFighter = key === FIGHTER_KEY && !shownImages.some((i) => i.key === FIGHTER_KEY);
      Object.assign(shown, {
        setDisplaySize,
        setScale,
        setPosition: (newX: number, newY?: number) => {
          shown.x = newX;
          shown.y = newY ?? newX;
          return shown;
        },
        setOrigin: () => shown,
        setInteractive: () => {
          shown.interactive = true;
          return shown;
        },
        disableInteractive: () => {
          shown.interactive = false;
          return shown;
        },
        removeInteractive: () => {
          shown.interactive = false;
          return shown;
        },
        setTexture: (newKey: string) => {
          texture = newKey;
          if (isFighter) {
            textureCalls.push({ at: now, key: newKey });
          }
          return shown;
        },
      });
      shownImages.push({ key, shown, texture: () => texture });
      return withFallback(shown);
    },
    text: (x: number, y: number, text: string, style: { fontSize: string }) => {
      let value = text;
      let fontSize = Number.parseFloat(style.fontSize);
      const { shown } = makeShown(x, y, () => ({ width: value.length * fontSize * 0.6, height: fontSize * 1.2 }));
      Object.assign(shown, {
        setOrigin: () => shown,
        setText: (newValue: string) => {
          value = newValue;
          return shown;
        },
        setPosition: (newX: number, newY?: number) => {
          shown.x = newX;
          shown.y = newY ?? newX;
          return shown;
        },
        setFontSize: (size: string | number) => {
          fontSize = typeof size === 'number' ? size : Number.parseFloat(size);
          return shown;
        },
        setInteractive: () => {
          shown.interactive = true;
          return shown;
        },
        disableInteractive: () => {
          shown.interactive = false;
          return shown;
        },
      });
      shownTexts.push({ text: () => value, shown });
      return withFallback(shown);
    },
  };

  const scene = new TitleScene();
  Object.assign(scene, {
    scale,
    events,
    input,
    sound,
    // the language buttons may draw with objects that this test does not check
    add: new Proxy(add, { get: (target, property) => (property in target ? Reflect.get(target, property) : () => withFallback({})) }),
    load: {
      image: (key: string, url: unknown) => {
        loaded.push({ kind: 'image', key, urls: [url], config: undefined });
      },
      svg: (key: string, url: unknown, config?: unknown) => {
        loaded.push({ kind: 'svg', key, urls: [url], config });
      },
      audio: (key: string, urls: unknown, config?: unknown) => {
        loaded.push({ kind: 'audio', key, urls: Array.isArray(urls) ? urls : [urls], config });
      },
    },
    cache: {
      audio: {
        exists: (key: string) => mode !== 'failed' && audioLoaded(key),
        has: (key: string) => mode !== 'failed' && audioLoaded(key),
        get: (key: string) => (mode !== 'failed' && audioLoaded(key) ? {} : undefined),
      },
    },
    time: {
      get now(): number {
        return now;
      },
      addEvent: addTimer,
      delayedCall: (delay: number, callback: Handler, args?: unknown[], callbackScope?: unknown) =>
        addTimer({ delay, callback, args, callbackScope }),
      removeEvent: (handle: { remove: () => void }) => handle.remove(),
      removeAllEvents: () => {
        for (const timer of timers) {
          timer.removed = true;
        }
      },
    },
    scene: {
      start: (key: string) => {
        starts.push({ at: now, key });
        shutdownPending = true;
      },
    },
  });
  scene.preload();
  scene.create();

  const fighterEntry = shownImages.find((i) => i.key === FIGHTER_KEY);
  const fighter = (): FighterFrame => {
    if (fighterEntry === undefined) {
      throw new Error('the fighter is not shown');
    }
    const { shown, texture } = fighterEntry;
    return { at: now, texture: texture(), x: shown.x, y: shown.y, width: shown.width, height: shown.height };
  };

  const targetOf = (target: TapTarget): Shown | undefined => {
    switch (target) {
      case 'fighter':
        return fighterEntry?.shown;
      case 'logo':
        return shownImages.find((i) => i.key === LOGO_KEY)?.shown;
      case 'title':
        return shownTexts.find((t) => t.text() === TITLE)?.shown;
      case 'subtitle':
        return shownTexts.find((t) => t.text() === SUBTITLE)?.shown;
      case 'version':
        return shownTexts.find((t) => t.text() === BUILD)?.shown;
      case 'background':
        return undefined;
    }
  };

  return {
    loaded,
    plays,
    starts,
    textureCalls,
    fighterFrames,
    errors,
    now: () => now,
    fighter,
    hasText: (text) => shownTexts.some((t) => t.text() === text),
    tap: (target) => {
      if (stopped) {
        return;
      }
      const shown = targetOf(target);
      const pointer = {
        x: shown?.x ?? 1,
        y: shown?.y ?? 1,
        worldX: shown?.x ?? 1,
        worldY: shown?.y ?? 1,
        button: 0,
        isDown: true,
        leftButtonDown: () => true,
        rightButtonDown: () => false,
      };
      const domEvent = { stopPropagation: () => undefined };
      const over = shown?.interactive === true ? [shown] : [];
      for (const hit of over) {
        guard(() => hit.emit('pointerdown', pointer, hit.width / 2, hit.height / 2, domEvent));
        guard(() => input.emit('gameobjectdown', pointer, hit, domEvent));
      }
      guard(() => input.emit('pointerdown', pointer, over));
      guard(() => input.emit('pointerup', pointer, over));
      for (const hit of over) {
        guard(() => hit.emit('pointerup', pointer, hit.width / 2, hit.height / 2, domEvent));
        guard(() => input.emit('gameobjectup', pointer, hit, domEvent));
      }
    },
    advance: (ms) => {
      const end = now + ms;
      while (now < end && !stopped) {
        now = Math.min(now + FRAME_MS, end);
        for (;;) {
          const due = timers.filter((t) => !t.removed && t.at <= now).sort((a, b) => a.at - b.at)[0];
          if (due === undefined) {
            break;
          }
          if (due.repeatsLeft > 0) {
            due.repeatsLeft -= 1;
            due.at += due.delay;
          } else {
            due.removed = true;
          }
          guard(() => due.callback.apply(due.scope, due.args));
        }
        if (fighterEntry !== undefined) {
          fighterFrames.push(fighter());
        }
        if (shutdownPending) {
          stopped = true;
          guard(() => events.emit('shutdown'));
          for (const timer of timers) {
            timer.removed = true;
          }
        }
      }
    },
    resize: (width, height) => {
      scale.width = width;
      scale.height = height;
      guard(() => scale.emit('resize', { width, height }, { width, height }, { width, height }, CANVAS_WIDTH, CANVAS_HEIGHT));
    },
  };
}

async function recordedPhraseMs(): Promise<number> {
  const module: unknown = await import(/* @vite-ignore */ `${WELCOME.url}?inline`);
  if (typeof module !== 'object' || module === null || !('default' in module) || typeof module.default !== 'string') {
    throw new Error('the welcome sound does not load as an inline asset');
  }
  const dataUrl = module.default;
  const bytes = Uint8Array.from(atob(dataUrl.slice(dataUrl.indexOf(WAV_DATA_URL_SEPARATOR) + WAV_DATA_URL_SEPARATOR.length)), (char) =>
    char.charCodeAt(0),
  );
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (offset: number): string => String.fromCharCode(...bytes.subarray(offset, offset + 4));
  let bytesPerSecond = 0;
  for (let offset = 12; offset + 8 <= bytes.length; ) {
    const size = view.getUint32(offset + 4, true);
    if (tag(offset) === 'fmt ') {
      bytesPerSecond = view.getUint32(offset + 16, true);
    }
    if (tag(offset) === 'data' && bytesPerSecond > 0) {
      return (Math.min(size, bytes.length - offset - 8) * 1000) / bytesPerSecond;
    }
    offset += 8 + size + (size % 2);
  }
  throw new Error('the welcome sound has no fmt chunk followed by a data chunk');
}

function shownPoses(calls: readonly TextureChange[], until: number): string[] {
  const poses: string[] = [];
  let current = FIGHTER_KEY;
  for (const call of calls.filter((c) => c.at < until)) {
    if (call.key !== current) {
      poses.push(call.key);
      current = call.key;
    }
  }
  return poses;
}

function expectArmsMoveInTurns(fake: FakeScene, tappedAt: number): void {
  const poses = shownPoses(fake.textureCalls, tappedAt + WELCOME.durationMs);
  expect(poses.length, `pose changes while the phrase plays: ${poses.join(', ')}`).toBeGreaterThanOrEqual(MIN_ARM_SWAPS);
  for (const pose of poses) {
    expect([FRONT_ARM_UP_KEY, BACK_ARM_UP_KEY], 'every pose is one of the two arm poses').toContain(pose);
  }
  expect(poses, 'both arm poses are shown').toEqual(expect.arrayContaining([FRONT_ARM_UP_KEY, BACK_ARM_UP_KEY]));
}

function expectOneSwitchAfterPhrase(fake: FakeScene, tappedAt: number): void {
  expect(fake.starts.map((s) => s.key), 'screen changes').toEqual([CHARACTER_SETUP_KEY]);
  const switchedAt = fake.starts[0]?.at ?? Number.NaN;
  expect(switchedAt, 'the screen changes after the phrase ends').toBeGreaterThanOrEqual(tappedAt + WELCOME.durationMs);
  expect(switchedAt, 'the screen changes within a second of the phrase end').toBeLessThanOrEqual(
    tappedAt + WELCOME.durationMs + SWITCH_GRACE_MS,
  );
}

describe('TitleScene greeting', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', async () => new Response(`${BUILD}\n`));
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('loads the welcome phrases of the four languages by their shared names before it draws', () => {
    const fake = startScene('working');

    const sounds = fake.loaded.filter((l) => l.kind === 'audio').map((l) => ({ key: l.key, urls: l.urls }));
    expect(sounds).toHaveLength(WELCOME_KEYS.length);
    expect(sounds).toEqual(
      expect.arrayContaining(WELCOME_KEYS.map((key) => ({ key, urls: [Object.values(TRAINER_WELCOME).find((sound) => sound.key === key)?.url] }))),
    );
  });

  it('loads both arm poses by their shared names at the raster size of the fighter', () => {
    const fake = startScene('working');
    const fighterLoad = fake.loaded.find((l) => l.key === FIGHTER_KEY);

    for (const [key, url] of [
      [FRONT_ARM_UP_KEY, FIGHTER_FRONT_ARM_UP.url],
      [BACK_ARM_UP_KEY, FIGHTER_BACK_ARM_UP.url],
    ] as const) {
      expect(fake.loaded, `pose ${key} is loaded`).toContainEqual({ kind: 'svg', key, urls: [url], config: fighterLoad?.config });
    }
  });

  it('plays the welcome phrase once when the fighter is tapped', () => {
    const fake = startScene('working');

    fake.tap('fighter');
    fake.advance(WELCOME.durationMs + SWITCH_GRACE_MS);

    expect(fake.plays).toEqual([WELCOME_KEY]);
    expect(fake.errors).toEqual([]);
  });

  it('plays the welcome phrase once on a tap that comes after a resize and a long wait', () => {
    const fake = startScene('working');
    fake.resize(390, 844);
    fake.advance(IDLE_MS);

    fake.tap('fighter');
    fake.advance(WELCOME.durationMs + SWITCH_GRACE_MS);

    expect(fake.plays).toEqual([WELCOME_KEY]);
  });

  it('moves the arms up and down in turns while the phrase plays', () => {
    const fake = startScene('working');

    fake.tap('fighter');
    const tappedAt = fake.now();
    fake.advance(WELCOME.durationMs);

    expectArmsMoveInTurns(fake, tappedAt);
  });

  it('keeps the fighter at the same place and size while his arms move', () => {
    const fake = startScene('working');
    const before = fake.fighter();

    fake.tap('fighter');
    const tappedAt = fake.now();
    fake.advance(WELCOME.durationMs);

    const during = fake.fighterFrames.filter((f) => f.at < tappedAt + WELCOME.durationMs);
    expect(new Set(during.map((f) => f.texture)).size, 'the fighter changes pose while the phrase plays').toBeGreaterThan(1);
    for (const frame of during) {
      expect({ x: frame.x, y: frame.y, width: frame.width, height: frame.height }, `fighter at ${frame.at} ms in pose ${frame.texture}`).toEqual({
        x: before.x,
        y: before.y,
        width: before.width,
        height: before.height,
      });
    }
  });

  it('opens the character setup screen once, after the phrase ends and within a second of its end', () => {
    const fake = startScene('working');

    fake.tap('fighter');
    const tappedAt = fake.now();
    fake.advance(WELCOME.durationMs + SWITCH_GRACE_MS);

    expectOneSwitchAfterPhrase(fake, tappedAt);
  });

  for (const mode of ['working', 'muted'] as const) {
    it(`keeps the title screen until the recorded Georgian phrase has played, then opens the character setup screen within a second, sound ${mode}`, async () => {
      const phraseMs = await recordedPhraseMs();
      expect(phraseMs, 'the recorded phrase is a spoken phrase').toBeGreaterThan(PHRASE_MIN_MS);
      const fake = startScene(mode);

      fake.tap('fighter');
      const tappedAt = fake.now();
      fake.advance(Math.ceil(phraseMs) - 1);

      expect(fake.starts, 'no change of screen while the phrase plays').toEqual([]);

      fake.advance(SWITCH_GRACE_MS + 1);

      expect(fake.starts.map((s) => s.key), 'screen changes').toEqual([CHARACTER_SETUP_KEY]);
      expect(fake.starts[0]?.at ?? Number.NaN, 'the screen changes within a second of the phrase end').toBeLessThanOrEqual(
        tappedAt + phraseMs + SWITCH_GRACE_MS,
      );
    });
  }

  for (const mode of ['muted', 'locked', 'failed'] as const) {
    it(`moves the arms and opens the character setup screen on time when the sound is ${mode}`, () => {
      const fake = startScene(mode);

      fake.tap('fighter');
      const tappedAt = fake.now();
      fake.advance(WELCOME.durationMs + SWITCH_GRACE_MS);

      expectArmsMoveInTurns(fake, tappedAt);
      expectOneSwitchAfterPhrase(fake, tappedAt);
    });
  }

  it('ignores more taps on the fighter during the greeting: one phrase and one change of screen', () => {
    const fake = startScene('working');

    fake.tap('fighter');
    const tappedAt = fake.now();
    fake.tap('fighter');
    fake.advance(WELCOME.durationMs / 2);
    fake.tap('fighter');
    fake.advance(WELCOME.durationMs - fake.now() + tappedAt);
    fake.tap('fighter');
    fake.advance(SWITCH_GRACE_MS);

    expect(fake.plays).toEqual([WELCOME_KEY]);
    expectOneSwitchAfterPhrase(fake, tappedAt);
  });

  it('ignores taps on the logo, the texts and the empty screen, and still greets on a later tap on the fighter', async () => {
    const fake = startScene('working');
    await vi.waitFor(() => {
      expect(fake.hasText(BUILD)).toBe(true);
    });

    for (const target of ['logo', 'title', 'subtitle', 'version', 'background'] as const) {
      fake.tap(target);
    }
    fake.advance(WELCOME.durationMs + SWITCH_GRACE_MS);

    expect(fake.plays, 'no phrase after taps elsewhere').toEqual([]);
    expect(fake.textureCalls, 'no arm movement after taps elsewhere').toEqual([]);
    expect(fake.starts, 'no change of screen after taps elsewhere').toEqual([]);

    fake.tap('fighter');
    fake.advance(FRAME_MS);

    expect(fake.plays, 'a tap on the fighter still greets').toEqual([WELCOME_KEY]);
  });
});

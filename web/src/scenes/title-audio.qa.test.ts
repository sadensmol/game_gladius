import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { FIGHTER, FIGHTER_BACK_ARM_UP, FIGHTER_FRONT_ARM_UP, TRAINER_WELCOME } from '../assets';
import { TitleScene } from './title';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {
    constructor(_config: unknown) {}
  },
}));

const CANVAS_WIDTH = 1280;
const CANVAS_HEIGHT = 720;
const FRAME_MS = 10;
const SWITCH_GRACE_MS = 1000;
const CHARACTER_SETUP_KEY = 'character-setup';
const LANGUAGE_KEY = 'gladius.language';
const GEORGIAN_WELCOME_KEY = 'trainer-welcome-ka';
const UKRAINIAN_WELCOME_KEY = 'trainer-welcome-uk';
const WELCOME = TRAINER_WELCOME.ka;
const RESUME = 'resume';

type ResumeOutcome = 'stays-asleep' | 'runs' | 'refused';
type Handler = (...args: unknown[]) => unknown;
type Timer = { at: number; delay: number; loop: boolean; callback: Handler; removed: boolean };

// as strict as an AudioContext: the state changes only when the resume promise settles
class FakeAudio {
  state: string;

  constructor(
    state: string,
    private readonly outcome: ResumeOutcome,
    private readonly log: string[],
  ) {
    this.state = state;
  }

  resume(): Promise<void> {
    this.log.push(RESUME);
    if (this.outcome === 'refused') {
      return Promise.reject(new DOMException('resume needs a user gesture', 'NotAllowedError'));
    }
    if (this.outcome === 'runs') {
      return Promise.resolve().then(() => {
        this.state = 'running';
      });
    }
    return Promise.resolve();
  }
}

type Shown = {
  readonly width: number;
  readonly height: number;
  on: (event: string, fn: Handler) => Shown;
  once: (event: string, fn: Handler) => Shown;
  emit: (event: string, ...args: unknown[]) => void;
};

// a drawn object: real events, and any other method returns the object, so a chain of calls goes on
function shownObject(onTexture?: (key: string) => void): Shown {
  const listeners: { event: string; fn: Handler; once: boolean }[] = [];
  const target = {
    width: 0,
    height: 0,
    on: (event: string, fn: Handler) => {
      listeners.push({ event, fn, once: false });
      return self;
    },
    once: (event: string, fn: Handler) => {
      listeners.push({ event, fn, once: true });
      return self;
    },
    emit: (event: string, ...args: unknown[]) => {
      for (const listener of listeners.filter((l) => l.event === event)) {
        if (listener.once) {
          listeners.splice(listeners.indexOf(listener), 1);
        }
        listener.fn(...args);
      }
    },
    setTexture: (key: string) => {
      onTexture?.(key);
      return self;
    },
  };
  const self: Shown = new Proxy(target, {
    get: (object, property) => (property in object || property === 'then' ? Reflect.get(object, property) : () => self),
  });
  return self;
}

type FakeTitle = {
  log: string[];
  plays: string[];
  starts: { at: number; key: string }[];
  poses: string[];
  errors: unknown[];
  tapFighter: () => void;
  advance: (ms: number) => void;
};

function startTitle(audio: (log: string[]) => FakeAudio): FakeTitle {
  const log: string[] = [];
  const plays: string[] = [];
  const starts: { at: number; key: string }[] = [];
  const poses: string[] = [];
  const errors: unknown[] = [];
  const timers: Timer[] = [];
  let now = 0;
  let fighter: Shown | undefined;

  const guard = (run: () => void): void => {
    try {
      run();
    } catch (error) {
      errors.push(error);
    }
  };
  const addTimer = (delay: number, loop: boolean, callback: Handler) => {
    const timer: Timer = { at: now + delay, delay, loop, callback, removed: false };
    timers.push(timer);
    return {
      remove: () => {
        timer.removed = true;
      },
      destroy: () => {
        timer.removed = true;
      },
    };
  };
  const add = {
    image: (_x: number, _y: number, key: string) => {
      if (key === FIGHTER.key && fighter === undefined) {
        fighter = shownObject((pose) => poses.push(pose));
        return fighter;
      }
      return shownObject();
    },
  };

  const scene = new TitleScene();
  Object.assign(scene, {
    scale: Object.assign(shownObject(), { width: CANVAS_WIDTH, height: CANVAS_HEIGHT }),
    events: shownObject(),
    input: shownObject(),
    add: new Proxy(add, { get: (target, property) => (property in target ? Reflect.get(target, property) : () => shownObject()) }),
    load: { image: () => undefined, svg: () => undefined, audio: () => undefined },
    cache: { audio: { exists: () => true, has: () => true, get: () => ({}) } },
    sound: {
      context: audio(log),
      mute: false,
      locked: false,
      play: (key: string) => {
        log.push(`play:${key}`);
        plays.push(key);
        return true;
      },
    },
    time: {
      get now(): number {
        return now;
      },
      addEvent: (config: { delay?: number; loop?: boolean; callback?: Handler }) =>
        addTimer(config.delay ?? 0, config.loop === true, config.callback ?? (() => undefined)),
      delayedCall: (delay: number, callback: Handler) => addTimer(delay, false, callback),
    },
    scene: {
      start: (key: string) => {
        starts.push({ at: now, key });
      },
    },
  });
  scene.preload();
  scene.create();

  return {
    log,
    plays,
    starts,
    poses,
    errors,
    tapFighter: () => {
      if (fighter === undefined) {
        throw new Error('the fighter is not shown');
      }
      const shown = fighter;
      guard(() => shown.emit('pointerdown', { x: 1, y: 1, isDown: true }, 0, 0, { stopPropagation: () => undefined }));
    },
    advance: (ms) => {
      const end = now + ms;
      while (now < end && starts.length === 0) {
        now = Math.min(now + FRAME_MS, end);
        for (const timer of timers.filter((t) => !t.removed && t.at <= now)) {
          if (timer.loop) {
            timer.at += timer.delay;
          } else {
            timer.removed = true;
          }
          guard(() => timer.callback());
        }
      }
    },
  };
}

function expectGreetingAsBefore(fake: FakeTitle): void {
  expect(fake.errors, 'errors of the greeting').toEqual([]);
  expect(fake.plays, 'phrases played').toEqual([GEORGIAN_WELCOME_KEY]);
  expect(fake.poses, 'both arm poses are shown').toEqual(expect.arrayContaining([FIGHTER_FRONT_ARM_UP.key, FIGHTER_BACK_ARM_UP.key]));
  expect(fake.starts.map((s) => s.key), 'screen changes').toEqual([CHARACTER_SETUP_KEY]);
  const switchedAt = fake.starts[0]?.at ?? Number.NaN;
  expect(switchedAt, 'the screen changes after the phrase ends').toBeGreaterThanOrEqual(WELCOME.durationMs);
  expect(switchedAt, 'the screen changes within a second of the phrase end').toBeLessThanOrEqual(WELCOME.durationMs + SWITCH_GRACE_MS);
}

describe('TitleScene greeting wakes the audio', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', async () => new Response('game_gladius sha-abc1234\n'));
    vi.stubGlobal('document', new EventTarget());
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('asks the asleep audio to start and plays the Georgian phrase on the first tap of a fresh launch', () => {
    const fake = startTitle((log) => new FakeAudio('suspended', 'runs', log));

    fake.tapFighter();

    expect(fake.log.filter((entry) => entry === RESUME).length, 'resumes on the tap').toBeGreaterThanOrEqual(1);
    expect(fake.plays).toEqual([GEORGIAN_WELCOME_KEY]);
  });

  it('asks the asleep audio to start and plays the phrase of the saved language', () => {
    const saved = new Map([[LANGUAGE_KEY, 'uk']]);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
    });
    const fake = startTitle((log) => new FakeAudio('suspended', 'runs', log));

    fake.tapFighter();

    expect(fake.log.filter((entry) => entry === RESUME).length, 'resumes on the tap').toBeGreaterThanOrEqual(1);
    expect(fake.plays).toEqual([UKRAINIAN_WELCOME_KEY]);
  });

  it('asks the asleep audio to start before the phrase starts', () => {
    const fake = startTitle((log) => new FakeAudio('suspended', 'stays-asleep', log));

    fake.tapFighter();

    expect(fake.log[0], 'first audio call of the tap').toBe(RESUME);
    expect(fake.log).toContain(`play:${GEORGIAN_WELCOME_KEY}`);
  });

  it('asks interrupted audio to start before the phrase starts', () => {
    const fake = startTitle((log) => new FakeAudio('interrupted', 'stays-asleep', log));

    fake.tapFighter();

    expect(fake.log[0], 'first audio call of the tap').toBe(RESUME);
    expect(fake.log).toContain(`play:${GEORGIAN_WELCOME_KEY}`);
  });

  it('greets as before when the audio wakes: one phrase, waving arms, the next screen on time, no error', async () => {
    const fake = startTitle((log) => new FakeAudio('suspended', 'runs', log));

    fake.tapFighter();
    await Promise.resolve();
    fake.advance(WELCOME.durationMs + SWITCH_GRACE_MS);

    expect(fake.log, 'the tap asks the audio to start').toContain(RESUME);
    expectGreetingAsBefore(fake);
  });

  it('greets as before when the browser refuses to wake the audio: one phrase, waving arms, the next screen on time, no error', async () => {
    const fake = startTitle((log) => new FakeAudio('suspended', 'refused', log));

    fake.tapFighter();
    await Promise.resolve();
    fake.advance(WELCOME.durationMs + SWITCH_GRACE_MS);

    expect(fake.log, 'the tap asks the audio to start').toContain(RESUME);
    expectGreetingAsBefore(fake);
  });
});

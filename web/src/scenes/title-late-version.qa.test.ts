import { afterEach, describe, expect, it, vi } from 'vitest';

import { TRAINER_WELCOME } from '../assets';
import { TitleScene } from './title';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scene: class {
    constructor(_config: unknown) {}
  },
}));

const FIGHTER_KEY = 'bjj-fighter';
const CHARACTER_SETUP_KEY = 'character-setup';
const BUILD = 'game_gladius sha-abc1234';
const SWITCH_GRACE_MS = 1000;
const FRAME_MS = 10;

type Handler = (...args: unknown[]) => unknown;
type Timer = { at: number; delay: number; loop: boolean; callback: Handler; removed: boolean };

type LateVersionScene = {
  starts: string[];
  writesAfterDestroy: string[];
  tapFighter: () => void;
  advance: (ms: number) => void;
};

function startScene(): LateVersionScene {
  const starts: string[] = [];
  const writesAfterDestroy: string[] = [];
  const timers: Timer[] = [];
  const shutdownHandlers: Handler[] = [];
  const destroyables: { destroyed: boolean }[] = [];
  let fighterDown: Handler | undefined;
  let now = 0;
  let shutdownPending = false;

  const handle = (onText?: (value: string) => void) => {
    const state = { destroyed: false };
    destroyables.push(state);
    const self: Record<string, unknown> = {};
    let chained: Record<string, unknown> = self;
    const chain = () => chained;
    Object.assign(self, {
      setOrigin: chain,
      setPosition: chain,
      setDisplaySize: chain,
      setFontSize: chain,
      setTexture: chain,
      setInteractive: chain,
      on: chain,
      off: chain,
      once: (event: string, fn: Handler) => {
        if (event === 'pointerdown' && onText === undefined) {
          fighterDown = fn;
        }
        return chained;
      },
      setText: (value: string) => {
        if (state.destroyed) {
          writesAfterDestroy.push(value);
        }
        onText?.(value);
        return chained;
      },
    });
    // any other method returns the same object, so a chain of calls goes on
    chained = new Proxy(self, {
      get: (target, property) => (property in target || property === 'then' ? Reflect.get(target, property) : chain),
    });
    return chained;
  };

  const addTimer = (delay: number, callback: Handler, loop: boolean) => {
    const timer: Timer = { at: now + delay, delay, loop, callback, removed: false };
    timers.push(timer);
    return { remove: () => (timer.removed = true), destroy: () => (timer.removed = true) };
  };

  const scene = new TitleScene();
  Object.assign(scene, {
    scale: { width: 1280, height: 720, on: () => undefined, off: () => undefined },
    events: {
      on: () => undefined,
      off: () => undefined,
      once: (event: string, fn: Handler) => {
        if (event === 'shutdown') {
          shutdownHandlers.push(fn);
        }
      },
    },
    load: { image: () => undefined, svg: () => undefined, audio: () => undefined },
    add: new Proxy(
      {
        image: (_x: number, _y: number, key: string) => (key === FIGHTER_KEY ? handle() : handle(() => undefined)),
        text: () => handle(() => undefined),
      },
      // the language buttons draw boxes and frames that this test does not check
      { get: (target, property) => (property in target ? Reflect.get(target, property) : () => handle(() => undefined)) },
    ),
    cache: { audio: { exists: () => true } },
    sound: { play: () => true },
    time: {
      addEvent: (config: { delay: number; loop?: boolean; callback: Handler }) => addTimer(config.delay, config.callback, config.loop === true),
      delayedCall: (delay: number, callback: Handler) => addTimer(delay, callback, false),
    },
    scene: {
      start: (key: string) => {
        starts.push(key);
        shutdownPending = true;
      },
    },
  });
  scene.preload();
  scene.create();

  return {
    starts,
    writesAfterDestroy,
    tapFighter: () => fighterDown?.(),
    advance: (ms) => {
      const end = now + ms;
      while (now < end) {
        now += FRAME_MS;
        for (const timer of timers.filter((t) => !t.removed && t.at <= now)) {
          if (timer.loop) {
            timer.at += timer.delay;
          } else {
            timer.removed = true;
          }
          timer.callback();
        }
        if (shutdownPending) {
          shutdownPending = false;
          for (const timer of timers) {
            timer.removed = true;
          }
          for (const fn of shutdownHandlers) {
            fn();
          }
          // Phaser destroys the display list on shutdown; a destroyed Text has no frame data left
          for (const item of destroyables) {
            item.destroyed = true;
          }
        }
      }
    },
  };
}

describe('TitleScene late version reply', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('writes no version text after the greeting opened the character setup screen', async () => {
    let answer: (response: Response) => void = () => undefined;
    const fetched = vi.fn(() => new Promise<Response>((resolve) => (answer = resolve)));
    vi.stubGlobal('fetch', fetched);
    const fake = startScene();

    fake.tapFighter();
    // a first launch greets in Georgian
    fake.advance(TRAINER_WELCOME.ka.durationMs + SWITCH_GRACE_MS);
    expect(fake.starts).toEqual([CHARACTER_SETUP_KEY]);
    expect(fetched).toHaveBeenCalledTimes(1);

    answer(new Response(`${BUILD}\n`));
    // proves an absence: a macrotask lets the whole fetch promise chain settle
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(fake.writesAfterDestroy).toEqual([]);
  });
});

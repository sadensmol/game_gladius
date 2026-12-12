import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ClockScene } from './scenes/clock';

type GameConfig = { readonly callbacks?: { readonly postBoot?: unknown } };

const started = vi.hoisted(() => ({ configs: [] as GameConfig[] }));

vi.mock('phaser', () => ({
  AUTO: 'phaser-auto',
  Scale: { RESIZE: 'scale-resize', Events: { RESIZE: 'resize' } },
  Game: class {
    constructor(config: GameConfig) {
      started.configs.push(config);
    }
  },
  Scene: class {
    constructor(_config: unknown) {}
  },
}));

describe('game entry with the clock', () => {
  beforeEach(() => {
    vi.stubGlobal('document', { documentElement: { lang: 'en' }, title: '' });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('starts the clock above the screens, once the game has added them', async () => {
    await import('./main');
    const postBoot = started.configs[0]?.callbacks?.postBoot;
    expect(postBoot, 'what the game calls after its start').toBeTypeOf('function');
    const added: unknown[][] = [];
    const game = {
      scene: { add: (...args: unknown[]) => added.push(args) },
      sound: { on: vi.fn(), off: vi.fn() },
      cache: { audio: { exists: () => false } },
      registry: { set: vi.fn() },
      events: { once: vi.fn() },
    };

    if (typeof postBoot === 'function') {
      postBoot(game);
    }

    expect(added, 'the scenes added above the screens').toEqual([['clock', ClockScene, true]]);
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';

const started = vi.hoisted(() => ({ sessionTypes: [] as unknown[] }));

vi.mock('phaser', () => ({
  AUTO: 'phaser-auto',
  Scale: { RESIZE: 'scale-resize', Events: { RESIZE: 'resize' } },
  Game: class {
    constructor(_config: unknown) {
      const browser: unknown = Reflect.get(globalThis, 'navigator');
      const session: unknown = typeof browser === 'object' && browser !== null ? Reflect.get(browser, 'audioSession') : undefined;
      started.sessionTypes.push(typeof session === 'object' && session !== null ? Reflect.get(session, 'type') : undefined);
    }
  },
  Scene: class {
    constructor(_config: unknown) {}
  },
}));

const PLAYBACK = 'playback';
const SAFARI_START_TYPE = 'auto';

describe('game entry audio role', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('asks Safari for the playback audio role before the game starts', async () => {
    vi.stubGlobal('document', { documentElement: { lang: 'en' }, title: '' });
    vi.stubGlobal('navigator', { audioSession: { type: SAFARI_START_TYPE } });
    vi.resetModules();
    const before = started.sessionTypes.length;

    await import('./main');

    expect(started.sessionTypes.slice(before), 'the audio role when the game starts').toEqual([PLAYBACK]);
  });
});

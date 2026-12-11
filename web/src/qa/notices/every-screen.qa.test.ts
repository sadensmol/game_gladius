import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { showNotice } from '../../notices';
import { CHARACTER_SETUP_SCENE_KEY, TRAINING_SCENE_KEY } from '../../scenes/scene-keys';
import { FakeClockScene } from './fake-clock-scene';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const FRAME_MS = 100;
const WORDS = 'Come closer.';

function clockOver(screen: string): FakeClockScene {
  const layer = new FakeClockScene({ width: 1180, height: 820 });
  Object.assign(Reflect.get(layer, 'scene'), { scene: { isActive: (key: string) => key === screen } });
  return layer;
}

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => 'en', setItem: () => undefined });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('the notification over each screen', () => {
  it.each(['title', CHARACTER_SETUP_SCENE_KEY, TRAINING_SCENE_KEY])('stays for five real seconds over the screen "%s" (TECH-134 AC1)', (screen) => {
    const layer = clockOver(screen);
    showNotice('comeCloser');
    layer.run(FRAME_MS);
    expect(layer.plateWords(), 'at first').toEqual([WORDS]);

    layer.run(4_700);
    expect(layer.plateWords(), 'just before the end').toEqual([WORDS]);

    layer.run(400);
    expect(layer.plateWords(), 'after five seconds').toEqual([]);
  });
});

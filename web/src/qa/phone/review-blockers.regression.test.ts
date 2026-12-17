import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import { TrainingScene } from '../../scenes/training';
import { ride } from './phone-game';

const runtime = vi.hoisted(() => ({ scenes: [] as object[] }));
vi.mock('phaser', () => ({
  Scene: class { constructor() { runtime.scenes.push(this); } },
  Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));

const ARROW = {
  code: 'ArrowRight', key: 'ArrowRight', altKey: false, ctrlKey: false, metaKey: false,
  target: { tagName: 'BODY' }, preventDefault: () => undefined,
};
const SHORT = { width: 844, height: 280 };
const NORMAL = { width: 1180, height: 820 };

beforeEach(() => { runtime.scenes.length = 0; vi.spyOn(Math, 'random').mockReturnValue(0.99); vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); runtime.scenes.length = 0; });

describe('phone review blocker regressions', () => {
  it.each(['before opening', 'during viewing'] as const)('does not replay ArrowRight repeats held $0 after Close', (heldWhen) => {
    const game = ride();
    const training = runtime.scenes.find((scene) => scene instanceof TrainingScene);
    assert(training instanceof TrainingScene);
    const keyboard = training.input.keyboard; assert(keyboard !== null);
    const inventory = game.checkpoint();
    if (heldWhen === 'before opening') {
      const initial = game.body().x;
      keyboard.emit('keydown', { ...ARROW, type: 'keydown', repeat: false }); game.run(100);
      expect(game.body().x).toBeGreaterThan(initial);
    }
    game.text('Use phone');
    if (heldWhen === 'during viewing') keyboard.emit('keydown', { ...ARROW, type: 'keydown', repeat: false });
    const position = { x: game.body().x, y: game.body().y };
    keyboard.emit('keydown', { ...ARROW, type: 'keydown', repeat: true }); game.run(100);
    expect({ x: game.body().x, y: game.body().y }).toEqual(position);
    game.text('Close');
    for (let repeat = 0; repeat < 3; repeat += 1) {
      keyboard.emit('keydown', { ...ARROW, type: 'keydown', repeat: true }); game.run(40);
      expect({ x: game.body().x, y: game.body().y }, 'OS repeats must not restore the cleared movement before key release').toEqual(position);
    }
    keyboard.emit('keyup', { ...ARROW, type: 'keyup', repeat: false }); game.run(100);
    expect({ x: game.body().x, y: game.body().y }).toEqual(position);
    keyboard.emit('keydown', { ...ARROW, type: 'keydown', repeat: false }); game.run(100);
    expect(game.body().x, 'a release followed by a fresh press restores walking').toBeGreaterThan(position.x);
    keyboard.emit('keyup', { ...ARROW, type: 'keyup', repeat: false });
    expect(game.checkpoint()).toEqual(inventory);
  });

  it.each(['resize an open viewer', 'open in a short viewport'] as const)('does not strand world input when attempting to $0', (scenario) => {
    const game = ride(); const inventory = game.checkpoint();
    game.resize(SHORT);
    const freePosition = game.body().x;
    game.holdKey('ArrowRight', 100);
    expect(game.body().x, 'the short viewport supports ordinary movement before phone use').toBeGreaterThan(freePosition);
    if (scenario === 'resize an open viewer') {
      game.resize(NORMAL);
      game.text('Use phone'); game.text('Next');
      expect(game.words()).toContain('Hip escape');
      game.resize({ width: 0, height: 0 });
      expect(game.words()).not.toContain('Close');
      game.resize(NORMAL);
      expect(game.words(), 'zero-size suspension preserves the selected card').toContain('Hip escape');
      expect(game.checkpoint()).toEqual(inventory);
      game.resize(SHORT);
    } else {
      if (game.words().includes('Use phone')) game.text('Use phone');
    }
    const close = game.shown().find((node) => node.kind === 'text' && node.text === 'Close'
      && node.x >= 0 && node.x < SHORT.width && node.y >= 0 && node.y < SHORT.height);
    if (close !== undefined) game.tap(close);
    expect(game.current()).toBe('training');
    const before = game.body().x;
    game.holdKey('ArrowRight', 100);
    expect(game.body().x, 'a nonzero viewport must provide a working exit or leave world input free').toBeGreaterThan(before);
    expect(game.room()).toBe('firstTrain');
    expect(game.checkpoint()).toEqual(inventory);
  });
});

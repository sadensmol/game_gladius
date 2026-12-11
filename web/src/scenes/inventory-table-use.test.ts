import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import { showNotice } from '../notices';
import { boxOf, FakeGame } from '../qa/club-entrance/fake-game';
import { goThrough, isHandAt, use, walkTo } from '../qa/metro-stops/moves';
import { TrainingScene } from './training';

const runtime = vi.hoisted(() => ({ scene: undefined as object | undefined }));
vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class { constructor() { runtime.scene = this; } },
}));
vi.mock('../notices', async (original) => ({ ...await original<typeof import('../notices')>(), showNotice: vi.fn() }));

const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null, setItem: vi.fn() });
});
afterEach(() => { runtime.scene = undefined; vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

function preparationFinishesDuringUse(): FakeGame {
  const frames = vi.spyOn(TrainingScene.prototype, 'update');
  const game = new FakeGame({
    room: 'mcdonalds', from: 'clubStreet',
    inventory: { slots: [APPLE, undefined, undefined, undefined], selected: 0 },
    order: { step: 'cooking', dishes: ['burger'], leftMs: 60_000 },
  });
  walkTo(game, 'table');
  const elapsed = frames.mock.calls.reduce((total, [, delta]) => total + delta, 0);
  assert(elapsed < 59_500);
  game.run(59_500 - elapsed);
  game.tapPushUp();
  game.run(500);
  return game;
}

describe('restaurant and inventory use exclusion', () => {
  it('accepts normal table eating after the inventory portion finishes without consuming the refused tray first', () => {
    const game = preparationFinishesDuringUse();
    use(game, 'table');
    expect(showNotice).toHaveBeenCalledWith('inventoryBusy');
    game.run(1_000);
    expect(isHandAt(game, 'table')).toBe(true);
    use(game, 'table');
    game.run(1_500);
    const scene = runtime.scene;
    assert(scene instanceof TrainingScene);
    const restart = vi.spyOn(scene.scene, 'restart');
    goThrough(game, 'left', 'clubStreet');
    expect(restart.mock.calls.at(-1)?.[0]).toMatchObject({
      order: { step: 'none' }, inventory: { slots: [undefined, undefined, undefined, undefined], selected: 0 },
    });
  });

  it('keeps the inventory food action unavailable during table eating and restores it afterward', () => {
    const game = new FakeGame({
      room: 'mcdonalds', from: 'clubStreet',
      inventory: { slots: [APPLE, undefined, undefined, undefined], selected: 0 },
      order: { step: 'served', tray: ['burger'], eating: undefined },
    });
    use(game, 'table');
    game.run(400);
    expect(game.pushUpButton()).toBeUndefined();
    game.run(1_100);
    expect(game.pushUpButton()).toBeDefined();
    game.tapPushUp();
    game.run(1_500);
    const scene = runtime.scene;
    assert(scene instanceof TrainingScene);
    const restart = vi.spyOn(scene.scene, 'restart');
    goThrough(game, 'left', 'clubStreet');
    expect(restart.mock.calls.at(-1)?.[0]).toMatchObject({
      order: { step: 'none' }, inventory: { slots: [undefined, undefined, undefined, undefined] },
    });
    expect(showNotice).not.toHaveBeenCalledWith('inventoryBusy');
  });

  it('refuses takeaway during inventory use without transferring the served portion', () => {
    const game = preparationFinishesDuringUse();
    const label = game.shown().find((shown) => shown.kind === 'text' && shown.text === 'Take away');
    assert(label !== undefined);
    const { left, top, width, height } = boxOf(label);
    game.tap({ x: left + width / 2, y: top + height / 2 });
    expect(showNotice).toHaveBeenCalledWith('inventoryBusy');
    const scene = runtime.scene;
    assert(scene instanceof TrainingScene);
    const restart = vi.spyOn(scene.scene, 'restart');
    goThrough(game, 'left', 'clubStreet');
    expect(restart.mock.calls.at(-1)?.[0]).toMatchObject({
      order: { step: 'served', tray: ['burger'], eating: undefined },
      inventory: { slots: [undefined, undefined, undefined, undefined], selected: 0 },
    });
  });
});

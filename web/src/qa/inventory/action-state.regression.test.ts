import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import { emptyInventory } from '../../inventory';
import { showNotice } from '../../notices';
import { addInventoryBar, inventoryLayout } from '../../scenes/inventory-bar';
import { TrainingScene } from '../../scenes/training';
import { TEXTS } from '../../texts';
import { boxOf, FakeGame } from '../club-entrance/fake-game';
import { goThrough, use, walkTo } from '../metro-stops/moves';

const runtime = vi.hoisted(() => ({ scene: undefined as object | undefined }));
vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class { constructor() { runtime.scene = this; } },
}));
vi.mock('../../notices', async (original) => ({ ...await original<typeof import('../../notices')>(), showNotice: vi.fn() }));

beforeEach(() => { vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() }); });
afterEach(() => { runtime.scene = undefined; vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('inventory action state regressions', () => {
  it('routes an independent contextual action while disabling its hidden slot callbacks', () => {
    const game = new FakeGame({ room: 'hall', from: 'bedroom' });
    const scene = runtime.scene;
    assert(scene instanceof TrainingScene);
    const select = vi.fn();
    const action = vi.fn();
    const bar = addInventoryBar(scene, TEXTS.en, select);
    bar.show(emptyInventory(), { slotsVisible: false, action: { label: 'Use item', use: action } });
    const label = game.shown().find((shown) => shown.kind === 'text' && shown.text === 'Use item');
    assert(label !== undefined);
    const { left, top, width, height } = boxOf(label);
    game.tap({ x: left + width / 2, y: top + height / 2 });
    expect(action).toHaveBeenCalledTimes(1);
    const slot = inventoryLayout(game.window.width, game.window.height)[0];
    assert(slot !== undefined);
    game.tap({ x: slot.x + slot.width / 2, y: slot.y + slot.height / 2 });
    expect(select).not.toHaveBeenCalled();
    bar.show(emptyInventory(), { slotsVisible: false });
    game.tap({ x: left + width / 2, y: top + height / 2 });
    expect(action).toHaveBeenCalledTimes(1);
  });

  it('refuses table eating while an inventory portion remains in use when preparation finishes', () => {
    const frames = vi.spyOn(TrainingScene.prototype, 'update');
    const game = new FakeGame({
      room: 'mcdonalds', from: 'clubStreet',
      inventory: { slots: [{ item: 'apple', sourceId: 'kitchen.fridge.apple' }, undefined, undefined, undefined], selected: 0 },
      order: { step: 'cooking', dishes: ['burger'], leftMs: 60_000 },
    });
    walkTo(game, 'table');
    const elapsed = frames.mock.calls.reduce((total, [, delta]) => total + delta, 0);
    assert(elapsed < 59_500);
    game.run(59_500 - elapsed);
    expect(game.pushUpButton()).toBeDefined();
    game.tapPushUp();
    game.run(500);
    use(game, 'table');
    const scene = runtime.scene;
    assert(scene instanceof TrainingScene);
    const restart = vi.spyOn(scene.scene, 'restart');
    goThrough(game, 'left', 'clubStreet');
    expect(restart.mock.calls.at(-1)?.[0]).toMatchObject({ order: { step: 'served', tray: ['burger'], eating: undefined } });
    expect(showNotice).toHaveBeenCalledWith('inventoryBusy');
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';

import { DISH_PICTURES } from '../../scenes/mcdonalds-dishes';
import { HAND_REACH } from '../../scenes/person-place';
import { handPlace, TrainingScene } from '../../scenes/training';
import { TEXTS } from '../../texts';
import { openCombinedGame } from '../inventory/combined-game';

vi.mock('phaser', () => ({
  Scene: class {}, Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));

const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const ITEMS = [
  { entry: { item: 'towel', sourceId: 'toilet.wardrobe.towel' }, kind: 'dry', action: 'Dry', remaining: 1000 },
  { entry: { item: 'toothbrush', sourceId: 'toilet.washCabinet.toothbrush' }, kind: 'brush', action: 'Brush teeth', remaining: 2000 },
] as const;

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('restaurant meal during household use', () => {
  it.each(ITEMS)('serves both dishes during $kind and resumes only the original remaining household time', ({ entry, kind, action, remaining }) => {
    const frames = vi.spyOn(TrainingScene.prototype, 'update');
    const game = openCombinedGame({ room: 'mcdonalds', from: 'clubStreet',
      inventory: { slots: [PLATE, undefined, entry, undefined], selected: 2 } });
    for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
    game.start();
    game.use('counter');
    game.text(TEXTS.en.mcdonalds.dishes.burger);
    game.text(TEXTS.en.mcdonalds.dishes.cola);
    game.text(TEXTS.en.mcdonalds.order);
    const orderedAfterFrame = frames.mock.calls.length;
    const table = handPlace('table', game.window.width, game.window.height);
    const reach = Math.min(game.window.width / 800, game.window.height / 600) * HAND_REACH;
    for (let step = 0; step < 300; step += 1) {
      const actor = game.body();
      const middle = actor.x + (0.5 - actor.originX) * actor.displayWidth;
      if (Math.abs(middle - table.x) < reach) break;
      game.holdKey(middle < table.x ? 'ArrowRight' : 'ArrowLeft', 40);
    }
    const actor = game.body();
    expect(Math.abs(actor.x + (0.5 - actor.originX) * actor.displayWidth - table.x)).toBeLessThan(reach);
    const elapsed = frames.mock.calls.slice(orderedAfterFrame).reduce((total, [, delta]) => total + delta, 0);
    expect(elapsed).toBeLessThan(9000);
    game.run(9000 - elapsed);
    game.text(action); game.run(1000);
    const pending = { slots: [PLATE, null, entry, null], selected: 2, using: { slot: 2, elapsedMs: 1000, kind } };
    expect(game.checkpoint()).toEqual(pending);
    expect(game.pictures(DISH_PICTURES.burger.key)).toHaveLength(1);
    expect(game.pictures(DISH_PICTURES.cola.key)).toHaveLength(1);
    game.run(500);
    expect(game.checkpoint()).toEqual(pending);
    game.use('table'); game.run(1499);
    expect(game.checkpoint()).toEqual(pending);
    expect(game.pictures(DISH_PICTURES.burger.key)).toHaveLength(1);
    game.run(1);
    expect(game.pictures(DISH_PICTURES.burger.key), 'the first served dish must finish through its normal table hand during household use').toHaveLength(0);
    expect(game.pictures(DISH_PICTURES.cola.key)).toHaveLength(1);
    expect(game.checkpoint()).toEqual(pending);
    game.run(500);
    expect(game.checkpoint()).toEqual(pending);
    game.use('table'); game.run(1499);
    expect(game.pictures(DISH_PICTURES.cola.key)).toHaveLength(1);
    expect(game.checkpoint()).toEqual(pending);
    game.run(1);
    expect(game.pictures(DISH_PICTURES.cola.key)).toHaveLength(0);
    expect(game.checkpoint()).toEqual(pending);
    game.run(remaining - 1);
    expect(game.checkpoint()).toEqual({ ...pending, using: { slot: 2, elapsedMs: remaining + 999, kind } });
    game.run(1);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, null, entry, null], selected: 2 });
  });
});

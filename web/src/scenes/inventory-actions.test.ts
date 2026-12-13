import { afterEach, assert, describe, expect, it, vi } from 'vitest';

import { openCombinedGame } from '../qa/inventory/combined-game';
import { inventoryLayout } from './inventory-bar';

vi.mock('phaser', () => ({
  Scene: class {}, Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));

const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;

afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('contextual inventory pointer targets', () => {
  it('keeps Eat separate from Practice after rotation without disabling the Practice target', () => {
    const game = openCombinedGame({
      room: 'club', from: 'clubStreet', kimonoOn: true,
      inventory: { slots: [APPLE, PLATE, undefined, undefined], selected: 0 },
    });
    for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
    game.start();
    game.until(() => game.words().includes('Practice'));
    for (const size of [
      { width: 1180, height: 820 }, { width: 820, height: 1180 },
      { width: 390, height: 844 }, { width: 844, height: 390 }, { width: 320, height: 568 },
    ]) {
      game.resize(size);
      const eatLabel = game.shown().find((node) => node.kind === 'text' && node.text === 'Eat');
      const practiceLabel = game.shown().find((node) => node.kind === 'text' && node.text === 'Practice');
      assert(eatLabel !== undefined && practiceLabel !== undefined);
      const eat = game.shown().find((node) => node.kind === 'rectangle' && node.interactive && node.x === eatLabel.x && node.y === eatLabel.y);
      const practice = game.shown().find((node) => node.kind === 'rectangle' && node.interactive && node.x === practiceLabel.x && node.y === practiceLabel.y);
      assert(eat !== undefined && practice !== undefined);
      expect(Math.abs(eat.y - practice.y), `${size.width}x${size.height}: complete targets remain separate`)
        .toBeGreaterThan((eat.displayHeight + practice.displayHeight) / 2);
      expect(eat.y - eat.displayHeight / 2).toBeGreaterThanOrEqual(0);
      expect(eat.y + eat.displayHeight / 2).toBeLessThanOrEqual(size.height);
    }
    game.text('Practice');
    expect(game.controlsUsed.at(-1)).toBe('Practice');
    game.run(20);
    expect(game.words()).not.toContain('Eat');
    expect(game.checkpoint()).toMatchObject({ slots: [APPLE, PLATE, null, null], selected: 0 });
  });

  it('draws Eat above world hands while leaving the independent source available after food use', () => {
    const game = openCombinedGame({
      room: 'street', from: 'ground', kimonoOn: true,
      inventory: { slots: [APPLE, PLATE, undefined, undefined], selected: 0 },
    });
    for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
    game.start();
    const source = game.pictures('room-apple').find((node) => node.depth !== game.body().depth);
    assert(source !== undefined);
    for (let step = 0; step < 300; step += 1) {
      const middle = game.body().x + (0.5 - game.body().originX) * game.body().displayWidth;
      if (Math.abs(middle - source.x) <= 20) break;
      game.holdKey(middle < source.x ? 'ArrowRight' : 'ArrowLeft', 40);
    }
    const hand = game.shown().find((node) => node.kind === 'circle' && node.interactive && node.x === source.x && node.y === source.y);
    const label = game.shown().find((node) => node.kind === 'text' && node.text === 'Eat');
    assert(hand !== undefined && label !== undefined);
    const action = game.shown().find((node) => node.kind === 'rectangle' && node.interactive && node.x === label.x && node.y === label.y);
    assert(action !== undefined);
    expect(action.depth).toBeGreaterThan(hand.depth);
    expect(label.depth).toBeGreaterThan(hand.depth);
    game.text('Eat');
    expect(game.checkpoint()).toEqual({ slots: [APPLE, PLATE, null, null], selected: 0, using: { slot: 0, elapsedMs: 0 } });
    game.run(1500);
    const slot = inventoryLayout(game.window.width, game.window.height)[1];
    assert(slot !== undefined);
    game.tap({ x: slot.x + slot.width / 2, y: slot.y + slot.height / 2 });
    game.tap({ x: source.x, y: source.y });
    expect(game.checkpoint()).toEqual({
      slots: [{ item: 'apple', sourceId: 'street.apple' }, PLATE, null, null], selected: 0,
    });
  });
});

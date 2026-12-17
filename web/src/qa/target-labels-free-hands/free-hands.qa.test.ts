import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import { type Inventory } from '../../inventory';
import { loadInventory } from '../../inventory-memory';
import { onNotice, type Notice } from '../../notices';
import { TEXTS } from '../../texts';
import { displayedSlots, startGame, visitBothSettings } from './test-helpers';

vi.mock('phaser', () => ({
  Scene: class {},
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));

const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const MUG = { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' } as const;
const TOWEL = { item: 'towel', sourceId: 'toilet.wardrobe.towel' } as const;
const TOOTHBRUSH = { item: 'toothbrush', sourceId: 'toilet.washCabinet.toothbrush' } as const;
const waterBottle = (remainingSips: number) => ({
  item: 'waterBottle',
  sourceId: 'kitchen.fridge.waterBottle',
  remainingSips,
}) as const;

const notices: Notice[] = [];
onNotice((notice) => { if (notice !== undefined) notices.push(notice); });

beforeEach(() => {
  notices.length = 0;
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

function tapSlot(game: ReturnType<typeof startGame>, index: 0 | 1 | 2 | 3): void {
  const slot = displayedSlots(game)[index];
  assert(slot !== undefined);
  game.tap({ x: slot.x, y: slot.y });
}

describe('selected-slot put-away and inventory lifecycle', () => {
  it('clears the carried item on a second tap of the selected occupied slot with all four slots full and preserves water sips', () => {
    const bottle = waterBottle(7);
    const inventory: Inventory = { slots: [APPLE, bottle, PLATE, MUG], selected: 2 };
    const game = startGame({ room: 'kitchen', from: 'hall', inventory });

    expect(game.pictures('room-plate')).toHaveLength(1);
    expect(game.words()).toContain(`${TEXTS.en.inventory.title} · ${TEXTS.en.inventory.items.plate}`);

    tapSlot(game, 2);

    const saved = game.checkpoint();
    expect(saved).toEqual({ slots: [APPLE, bottle, PLATE, MUG] });
    expect(game.pictures('room-plate')).toHaveLength(0);
    expect(game.words()).toContain(`${TEXTS.en.inventory.title} · ${TEXTS.en.inventory.empty}`);
  });

  it('frees hands from boundary slots including a selected water bottle without spending sips or permitting a fifth pickup', () => {
    const bottle = waterBottle(5);
    const inventory: Inventory = { slots: [bottle, APPLE, PLATE, MUG], selected: 0 };
    const game = startGame({ room: 'bedroom', from: 'hall', inventory });

    tapSlot(game, 0);
    expect(game.checkpoint()).toEqual({ slots: [bottle, APPLE, PLATE, MUG] });
    expect(game.words()).toContain(`${TEXTS.en.inventory.title} · ${TEXTS.en.inventory.empty}`);

    tapSlot(game, 3);
    expect(game.checkpoint()).toEqual({ slots: [bottle, APPLE, PLATE, MUG], selected: 3 });
    tapSlot(game, 3);
    expect(game.checkpoint()).toEqual({ slots: [bottle, APPLE, PLATE, MUG] });

    tapSlot(game, 1);
    expect(game.checkpoint()).toEqual({ slots: [bottle, APPLE, PLATE, MUG], selected: 1 });
    game.tap({ x: 10, y: 10 });
    game.run(20);
    expect(game.checkpoint()).toEqual({ slots: [bottle, APPLE, PLATE, MUG], selected: 1 });

    tapSlot(game, 1);
    expect(game.checkpoint()).toEqual({ slots: [bottle, APPLE, PLATE, MUG] });

    game.use('bedsideTable');
    game.use('bedsideCookies');
    expect(notices).toContain('inventoryFull');
    expect(game.checkpoint()).toEqual({ slots: [bottle, APPLE, PLATE, MUG] });
  });

  it('reselects an occupied slot from free hands and switches between occupied slots without altering entries', () => {
    const bottle = waterBottle(6);
    const inventory: Inventory = { slots: [APPLE, bottle, PLATE, MUG], selected: 2 };
    const game = startGame({ room: 'kitchen', from: 'hall', inventory });

    tapSlot(game, 2);
    expect(game.checkpoint()).toEqual({ slots: [APPLE, bottle, PLATE, MUG] });
    expect(game.pictures('room-plate')).toHaveLength(0);

    tapSlot(game, 2);
    expect(game.checkpoint()).toEqual({ slots: [APPLE, bottle, PLATE, MUG], selected: 2 });
    expect(game.pictures('room-plate')).toHaveLength(1);

    tapSlot(game, 0);
    expect(game.checkpoint()).toEqual({ slots: [APPLE, bottle, PLATE, MUG], selected: 0 });
    expect(game.pictures('room-apple')).toHaveLength(1);
    expect(game.pictures('room-plate')).toHaveLength(0);
  });

  it('preserves empty-slot clearing and free-handed walking and jumping with a partial bag', () => {
    const inventory: Inventory = { slots: [APPLE, PLATE, undefined, undefined], selected: 0 };
    const game = startGame({ room: 'bedroom', from: 'hall', inventory });

    tapSlot(game, 2);
    expect(game.checkpoint()).toEqual({ slots: [APPLE, PLATE, null, null] });
    expect(game.pictures('room-apple')).toHaveLength(0);

    tapSlot(game, 1);
    expect(game.checkpoint()).toEqual({ slots: [APPLE, PLATE, null, null], selected: 1 });
    expect(game.pictures('room-plate')).toHaveLength(1);

    tapSlot(game, 1);
    expect(game.checkpoint()).toEqual({ slots: [APPLE, PLATE, null, null] });
    expect(game.pictures('room-plate')).toHaveLength(0);

    const startX = game.body().x;
    const groundY = game.body().y;
    game.holdKey('ArrowRight', 240);
    expect(game.body().x).toBeGreaterThan(startX);
    game.key('ArrowUp');
    game.run(120);
    expect(game.body().y).toBeLessThan(groundY);
    game.key('ArrowUp', 'keyup');
    expect(game.pictures('room-apple')).toHaveLength(0);
    expect(game.pictures('room-plate')).toHaveLength(0);
    expect(game.checkpoint()).toEqual({ slots: [APPLE, PLATE, null, null] });
  });

  it('preserves gesture-produced free hands and partial water across both settings screens, room travel and device save reload', () => {
    const bottle = waterBottle(6);
    const inventory: Inventory = { slots: [APPLE, bottle, PLATE, MUG], selected: 1 };
    const game = startGame({ room: 'kitchen', from: 'hall', inventory });

    tapSlot(game, 1);
    expect(game.checkpoint()).toEqual({ slots: [APPLE, bottle, PLATE, MUG] });
    expect(game.pictures('room-water-bottle')).toHaveLength(0);

    visitBothSettings(game);
    expect(game.room()).toBe('kitchen');
    expect(game.checkpoint()).toEqual({ slots: [APPLE, bottle, PLATE, MUG] });
    expect(game.pictures('room-water-bottle')).toHaveLength(0);

    game.use('leftDoor');
    game.until(() => game.room() === 'hall');
    expect(game.transitions.at(-1)?.data).toMatchObject({
      room: 'hall',
      carried: undefined,
      inventory: { slots: [APPLE, bottle, PLATE, MUG] },
    });
    expect(game.transitions.at(-1)?.data?.inventory?.selected).toBeUndefined();

    const saved = game.checkpoint();
    expect(saved).toEqual({ slots: [APPLE, bottle, PLATE, MUG] });
    const reloaded = loadInventory();
    expect(reloaded).toEqual({ slots: [APPLE, bottle, PLATE, MUG] });
    expect(reloaded.selected).toBeUndefined();

    const fresh = startGame({ room: 'bedroom', inventory: reloaded });
    expect(fresh.words()).toContain(`${TEXTS.en.inventory.title} · ${TEXTS.en.inventory.empty}`);
    expect(fresh.pictures('room-water-bottle')).toHaveLength(0);
    expect(fresh.checkpoint()).toEqual({ slots: [APPLE, bottle, PLATE, MUG] });
  });

  it('retains live free hands and belongings across settings and travel when storage writes fail and avoids duplicating put-away sources', () => {
    const bottle = waterBottle(4);
    const inventory: Inventory = { slots: [APPLE, bottle, PLATE, MUG], selected: 0 };
    const game = startGame({ room: 'kitchen', from: 'hall', inventory });

    game.refuseSaves();
    tapSlot(game, 0);
    expect(game.refusedWrites()).toBeGreaterThan(0);
    expect(game.pictures('room-apple')).toHaveLength(0);
    expect(game.words()).toContain(`${TEXTS.en.inventory.title} · ${TEXTS.en.inventory.empty}`);

    visitBothSettings(game);
    game.use('leftDoor');
    game.until(() => game.room() === 'hall');
    expect(game.transitions.at(-1)?.data).toMatchObject({
      room: 'hall',
      carried: undefined,
      inventory: { slots: [APPLE, bottle, PLATE, MUG] },
    });
    expect(game.transitions.at(-1)?.data?.inventory?.selected).toBeUndefined();

    const sourceGame = startGame({
      room: 'kitchen',
      from: 'hall',
      inventory: { slots: [APPLE, PLATE, undefined, undefined], selected: 0 },
    });
    tapSlot(sourceGame, 0);
    expect(sourceGame.checkpoint()).toEqual({ slots: [APPLE, PLATE, null, null] });
    sourceGame.use('fridge');
    sourceGame.use('apple');
    expect(sourceGame.checkpoint()).toEqual({ slots: [null, PLATE, null, null] });
  });

  it('refuses free-hands tap with inventoryBusy during unfinished drying and brushing and allows freeing hands once finished', () => {
    const cases = [
      { entry: TOWEL, kind: 'dry', action: TEXTS.en.inventory.dry, remainingMs: 1600 },
      { entry: TOOTHBRUSH, kind: 'brush', action: TEXTS.en.inventory.brush, remainingMs: 2600 },
    ] as const;

    for (const { entry, kind, action, remainingMs } of cases) {
      notices.length = 0;
      const game = startGame({
        room: 'toilet',
        from: 'bedroom',
        inventory: { slots: [entry, PLATE, MUG, waterBottle(6)], selected: 0 },
      });
      game.text(action);
      game.run(400);

      tapSlot(game, 0);
      expect(notices).toContain('inventoryBusy');
      expect(game.checkpoint()).toEqual({
        slots: [entry, PLATE, MUG, waterBottle(6)],
        selected: 0,
        using: { slot: 0, elapsedMs: 400, kind },
      });

      game.run(remainingMs);
      expect(game.checkpoint()).toEqual({
        slots: [entry, PLATE, MUG, waterBottle(6)],
        selected: 0,
      });

      tapSlot(game, 0);
      expect(game.checkpoint()).toEqual({
        slots: [entry, PLATE, MUG, waterBottle(6)],
      });
    }
  });

  it('refuses free-hands tap with inventoryBusy during unfinished food eating including across settings pause without losing progress', () => {
    const bottle = waterBottle(6);
    const game = startGame({
      room: 'kitchen',
      from: 'hall',
      inventory: { slots: [APPLE, PLATE, MUG, bottle], selected: 0 },
    });

    game.text(TEXTS.en.inventory.eat);
    game.run(400);
    tapSlot(game, 0);
    expect(notices).toContain('inventoryBusy');
    expect(game.checkpoint()).toEqual({
      slots: [APPLE, PLATE, MUG, bottle],
      selected: 0,
      using: { slot: 0, elapsedMs: 400 },
    });

    notices.length = 0;
    game.button('gameSettings');
    game.run(2_000);
    game.text('Back');
    tapSlot(game, 0);
    expect(notices).toContain('inventoryBusy');
    expect(game.checkpoint()).toEqual({
      slots: [APPLE, PLATE, MUG, bottle],
      selected: 0,
      using: { slot: 0, elapsedMs: 400 },
    });

    game.run(1_100);
    expect(game.checkpoint()).toEqual({
      slots: [null, PLATE, MUG, bottle],
      selected: 0,
    });

    tapSlot(game, 1);
    expect(game.checkpoint()).toEqual({ slots: [null, PLATE, MUG, bottle], selected: 1 });
    tapSlot(game, 1);
    expect(game.checkpoint()).toEqual({ slots: [null, PLATE, MUG, bottle] });
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';

import { advanceItemUse, type Inventory, returnItem, selectInventorySlot, startHouseholdUse, startItemUse, takeItem } from '../../inventory';
import { loadInventory } from '../../inventory-memory';

const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const ACTIVITIES = [
  { kind: 'dry', item: 'towel', sourceId: 'toilet.wardrobe.towel', duration: 2000 },
  { kind: 'brush', item: 'toothbrush', sourceId: 'toilet.washCabinet.toothbrush', duration: 3000 },
] as const;

afterEach(() => { vi.unstubAllGlobals(); });

describe('household inventory rules', () => {
  it.each(ACTIVITIES)('$kind keeps the same selected source through its exact active duration', ({ kind, item, sourceId, duration }) => {
    const entry = { item, sourceId };
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ slots: [PLATE, null, entry, APPLE], selected: 2 }) });
    const inventory = loadInventory();
    const started = startHouseholdUse(inventory, kind);
    expect(started).toEqual({ slots: [PLATE, undefined, entry, APPLE], selected: 2, using: { slot: 2, elapsedMs: 0, kind } });
    const almost = advanceItemUse(started, duration - 1);
    expect(almost.using).toEqual({ slot: 2, elapsedMs: duration - 1, kind });
    expect(almost.slots[2]).toBe(inventory.slots[2]);
    const completed = advanceItemUse(almost, 1);
    expect(completed).toEqual({ slots: inventory.slots, selected: 2 });
    expect(completed.slots[2]).toBe(inventory.slots[2]);
    expect(advanceItemUse(completed, 10_000)).toEqual(completed);
  });

  it.each(ACTIVITIES)('$kind refuses busy mutations and invalid deltas without restarting or losing a possession', ({ kind, item, sourceId, duration }) => {
    const entry = { item, sourceId };
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ slots: [PLATE, null, entry, APPLE], selected: 2 }) });
    const inventory = loadInventory();
    expect(startItemUse(inventory)).toEqual(inventory);
    expect(startHouseholdUse(inventory, kind === 'dry' ? 'brush' : 'dry')).toEqual(inventory);
    const started = startHouseholdUse(inventory, kind);
    const partial = advanceItemUse(started, 400);
    expect(takeItem(partial, { item: 'soap', sourceId: 'toilet.washCabinet.soap' })).toEqual({ outcome: 'busy', inventory: partial });
    expect(startHouseholdUse(partial, kind)).toEqual(partial);
    expect(startHouseholdUse(partial, kind === 'dry' ? 'brush' : 'dry')).toEqual(partial);
    expect(startItemUse(partial)).toEqual(partial);
    expect(selectInventorySlot(partial, 0)).toEqual(partial);
    expect(returnItem(partial, sourceId)).toEqual(partial);
    expect(returnItem(partial, PLATE.sourceId)).toEqual(partial);
    for (const delta of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) expect(advanceItemUse(partial, delta)).toEqual(partial);
    expect(partial.using).toEqual({ slot: 2, elapsedMs: 400, kind });
    expect(advanceItemUse(partial, duration * 10)).toEqual({ slots: [PLATE, undefined, entry, APPLE], selected: 2 });
    for (const wrong of [
      { slots: [APPLE, undefined, undefined, undefined], selected: 0 },
      { slots: [PLATE, undefined, undefined, undefined], selected: 0 },
      { slots: [undefined, undefined, undefined, undefined] },
      { slots: [APPLE, PLATE, undefined, undefined], selected: 0, using: { slot: 0, elapsedMs: 400 } },
    ] satisfies readonly Inventory[]) expect(startHouseholdUse(wrong, kind)).toEqual(wrong);
  });
});

import { describe, expect, it } from 'vitest';

import { advanceItemUse, emptyInventory, type Inventory, type InventoryEntry, returnItem, selectInventorySlot, startItemUse, takeItem } from '../../inventory';
import { TEXTS } from '../../texts';

const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const TWO: Inventory = { slots: [APPLE, PLATE, undefined, undefined], selected: 1 };

describe('inventory rules', () => {
  it('provides a nonempty full-inventory refusal in every game language', () => {
    for (const language of ['ka', 'ru', 'uk', 'en'] as const) {
      expect(TEXTS[language].notices).toHaveProperty('inventoryFull', expect.stringMatching(/\S/));
    }
  });
  it('takes an item into the first hole without replacing another possession', () => {
    expect(takeItem(TWO, { item: 'soap', sourceId: 'toilet.washCabinet.soap' })).toEqual({
      outcome: 'taken', inventory: { slots: [APPLE, PLATE, { item: 'soap', sourceId: 'toilet.washCabinet.soap' }, undefined], selected: 2 },
    });
    expect(TWO.slots).toEqual([APPLE, PLATE, undefined, undefined]);
  });

  it('refuses a repeated source with alreadyHeld rather than creating a duplicate', () => {
    expect(takeItem(TWO, APPLE)).toEqual({ outcome: 'alreadyHeld', inventory: TWO });
  });

  it('selects an occupied slot without moving any entries', () => {
    expect(selectInventorySlot(TWO, 0)).toEqual({ ...TWO, selected: 0 });
    expect(TWO.selected).toBe(1);
  });

  it('clears the hand on an empty slot without deleting possessions', () => {
    const result = selectInventorySlot(TWO, 3);
    expect(result.selected).toBeUndefined();
    expect(result.slots).toEqual(TWO.slots);
  });

  it('returns only the original source item even when another slot is selected', () => {
    expect(returnItem(TWO, APPLE.sourceId)).toEqual({ slots: [undefined, PLATE, undefined, undefined], selected: 1 });
  });

  it('returns the last selected possession without compacting slot indices', () => {
    const inventory: Inventory = { slots: [undefined, undefined, undefined, APPLE], selected: 3 };
    const result = returnItem(inventory, APPLE.sourceId);
    expect(result.slots).toEqual([undefined, undefined, undefined, undefined]);
    expect(result.selected === undefined || result.selected === 3).toBe(true);
  });

  it('starts and completes only the selected portion in 1500 active milliseconds', () => {
    const inventory: Inventory = { ...TWO, selected: 0 };
    const started = startItemUse(inventory);
    expect(started.using).toEqual({ slot: 0, elapsedMs: 0 });
    const partial = advanceItemUse(started, 400);
    expect(partial.using).toEqual({ slot: 0, elapsedMs: 400 });
    expect(advanceItemUse(partial, 1100)).toEqual({ slots: [undefined, PLATE, undefined, undefined], selected: 0 });
  });

  it('refuses pickup while a portion is in use with busy and preserves its progress', () => {
    const inventory: Inventory = { ...TWO, selected: 0, using: { slot: 0, elapsedMs: 400 } };
    expect(takeItem(inventory, { item: 'burger' })).toEqual({ outcome: 'busy', inventory });
  });

  it('repeated use and blocked selection or return cannot restart or replace the active portion', () => {
    const inventory: Inventory = { ...TWO, selected: 0, using: { slot: 0, elapsedMs: 400 } };
    expect(startItemUse(inventory)).toEqual(inventory);
    expect(selectInventorySlot(inventory, 1)).toEqual(inventory);
    expect(returnItem(inventory, APPLE.sourceId)).toEqual(inventory);
    const completed = advanceItemUse(inventory, 1100);
    expect(completed.slots).toEqual([undefined, PLATE, undefined, undefined]);
    expect(advanceItemUse(completed, 5000)).toEqual(completed);
  });

  it('supports every current takeable kind through acquisition and applicable use', () => {
    const entries: readonly InventoryEntry[] = [
      { item: 'plate' }, { item: 'mug' }, { item: 'pasta' }, { item: 'apple' }, { item: 'milk' }, { item: 'cookies' },
      { item: 'jam' }, { item: 'pie' }, { item: 'cookedPasta' }, { item: 'soap' }, { item: 'shampoo' }, { item: 'towel' },
      { item: 'burger' }, { item: 'fries' }, { item: 'nuggets' }, { item: 'cola' }, { item: 'iceCream' }, { item: 'applePie' },
    ];
    for (const entry of entries) {
      const result = takeItem(emptyInventory(), entry);
      expect(result.outcome, entry.item).toBe('taken');
      expect(result.inventory.slots).toEqual([entry, undefined, undefined, undefined]);
      const selected = selectInventorySlot(result.inventory, 0);
      const used = advanceItemUse(startItemUse(selected), 1500);
      const food = ['apple', 'milk', 'cookies', 'jam', 'pie', 'cookedPasta', 'burger', 'fries', 'nuggets', 'cola', 'iceCream', 'applePie'].includes(entry.item);
      expect(used.slots[0], entry.item).toEqual(food ? undefined : entry);
    }
  });

  it('keeps same-kind objects from different sources in separate slots', () => {
    const inventory: Inventory = { slots: [APPLE, undefined, undefined, undefined], selected: 0 };
    const outdoor = { item: 'apple', sourceId: 'street.apple' } as const;
    expect(takeItem(inventory, outdoor)).toEqual({ outcome: 'taken', inventory: { slots: [APPLE, outdoor, undefined, undefined], selected: 1 } });
  });
});

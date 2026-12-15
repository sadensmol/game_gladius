import { describe, expect, it } from 'vitest';

import { advanceItemUse, drinkWater, type Inventory, refillWaterBottle, returnItem, selectInventorySlot, takeItem } from '../../inventory';

const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const BOTTLE = { item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', remainingSips: 9 } as const;
const BAG: Inventory = { slots: [APPLE, undefined, BOTTLE, undefined], selected: 0 };

describe('finite training bottle', () => {
  it('drinks one sip from an unselected bottle without replacing possessions', () => {
    expect(drinkWater(BAG, 2)).toEqual({ outcome: 'drank', inventory: { ...BAG, slots: [APPLE, undefined, { ...BOTTLE, remainingSips: 8 }, undefined] } });
    expect(BAG.slots[2]).toEqual(BOTTLE);
  });

  it('refuses an empty bottle with empty and keeps it owned', () => {
    const inventory: Inventory = { ...BAG, slots: [APPLE, undefined, { ...BOTTLE, remainingSips: 0 }, undefined] };
    expect(drinkWater(inventory, 2)).toEqual({ outcome: 'empty', inventory });
  });

  it('refuses drinking during unfinished food use with busy', () => {
    const inventory: Inventory = { ...BAG, using: { slot: 0, elapsedMs: 400 } };
    expect(drinkWater(inventory, 2)).toEqual({ outcome: 'busy', inventory });
  });

  it('returns and retakes the same partial bottle', () => {
    const returned = returnItem(BAG, BOTTLE.sourceId);
    expect(returned).toEqual({ slots: [APPLE, undefined, undefined, undefined], selected: 0, storedWaterSips: 9 });
    expect(takeItem(returned, { ...BOTTLE, remainingSips: 12 })).toEqual({
      outcome: 'taken', inventory: { slots: [APPLE, BOTTLE, undefined, undefined], selected: 1 },
    });
  });

  it('keeps returned empty contents through unrelated selection and food completion', () => {
    const inventory: Inventory = { ...BAG, slots: [APPLE, undefined, { ...BOTTLE, remainingSips: 0 }, undefined] };
    const returned = returnItem(inventory, BOTTLE.sourceId);
    const cleared = selectInventorySlot(returned, 3);
    const completed = advanceItemUse({ ...cleared, selected: 0, using: { slot: 0, elapsedMs: 400 } }, 1100);
    expect(takeItem(completed, { ...BOTTLE, remainingSips: 12 })).toEqual({
      outcome: 'taken', inventory: { slots: [{ ...BOTTLE, remainingSips: 0 }, undefined, undefined, undefined], selected: 0 },
    });
  });

  it('refills the partial bottle without changing selection or another possession', () => {
    expect(refillWaterBottle(BAG, 2)).toEqual({ ...BAG, slots: [APPLE, undefined, { ...BOTTLE, remainingSips: 12 }, undefined] });
    expect(BAG.slots[2]).toEqual(BOTTLE);
  });

  it('refills an empty owned bottle rather than creating another bottle', () => {
    const inventory: Inventory = { ...BAG, slots: [APPLE, undefined, { ...BOTTLE, remainingSips: 0 }, undefined] };
    expect(refillWaterBottle(inventory, 2)).toEqual({ ...BAG, slots: [APPLE, undefined, { ...BOTTLE, remainingSips: 12 }, undefined] });
  });
});

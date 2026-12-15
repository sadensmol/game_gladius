import { afterEach, describe, expect, it, vi } from 'vitest';

import { takeItem } from '../../inventory';
import { loadInventory } from '../../inventory-memory';

const KEY = 'gladius.inventory';
const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const BURGER = { item: 'burger' } as const;
const BOTTLE = { item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', remainingSips: 12 } as const;
const SAVED_FOOD = { slots: [APPLE, null, BURGER, null], selected: 2 };

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('returned water save validation without a held bottle', () => {
  it.each([
    { label: 'null', amount: null },
    { label: 'negative', amount: -1 },
    { label: 'above capacity', amount: 13 },
    { label: 'fractional', amount: 1.5 },
    { label: 'string', amount: '9' },
  ])('keeps present-invalid $label returned water empty on the next pickup', ({ amount }) => {
    const raw = JSON.stringify({ ...SAVED_FOOD, storedWaterSips: amount });
    const writes = vi.fn();
    vi.stubGlobal('localStorage', { getItem: (key: string) => key === KEY ? raw : null, setItem: writes });
    const loaded = loadInventory();
    expect(loaded).toEqual({ slots: [APPLE, undefined, BURGER, undefined], selected: 2, storedWaterSips: 0 });
    expect(takeItem(loaded, BOTTLE)).toEqual({ outcome: 'taken',
      inventory: { slots: [APPLE, { ...BOTTLE, remainingSips: 0 }, BURGER, undefined], selected: 1 } });
    expect(loaded.selected).toBe(2);
    expect(writes).not.toHaveBeenCalled();
  });

  it('uses twelve source sips only when the returned amount field is absent', () => {
    const raw = JSON.stringify(SAVED_FOOD);
    const writes = vi.fn();
    vi.stubGlobal('localStorage', { getItem: (key: string) => key === KEY ? raw : null, setItem: writes });
    const loaded = loadInventory();
    expect(loaded).toEqual({ slots: [APPLE, undefined, BURGER, undefined], selected: 2 });
    expect(takeItem(loaded, BOTTLE)).toEqual({ outcome: 'taken',
      inventory: { slots: [APPLE, BOTTLE, BURGER, undefined], selected: 1 } });
    expect(loaded.selected).toBe(2);
    expect(writes).not.toHaveBeenCalled();
  });
});

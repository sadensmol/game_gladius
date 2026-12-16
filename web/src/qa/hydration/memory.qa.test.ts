import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Inventory } from '../../inventory';
import { loadInventory, saveInventory } from '../../inventory-memory';

const KEY = 'gladius.inventory';
const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const BOTTLE = { item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', remainingSips: 7 } as const;

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('water device memory', () => {
  it('round trips a partial bottle alongside selected unfinished food', () => {
    const records = new Map<string, string>();
    const writes = vi.fn((key: string, value: string) => { records.set(key, value); });
    vi.stubGlobal('localStorage', { getItem: (key: string) => records.get(key) ?? null, setItem: writes });
    const inventory: Inventory = { slots: [APPLE, undefined, BOTTLE, undefined], selected: 0, using: { slot: 0, elapsedMs: 400 } };
    saveInventory(inventory);
    expect(loadInventory()).toEqual(inventory);
    expect(writes).toHaveBeenCalledTimes(1);
    expect([...records.keys()]).toEqual([KEY]);
  });

  it('round trips returned empty water without implicitly refilling it', () => {
    const records = new Map<string, string>();
    vi.stubGlobal('localStorage', { getItem: (key: string) => records.get(key) ?? null, setItem: (key: string, value: string) => records.set(key, value) });
    const inventory: Inventory = { slots: [APPLE, undefined, undefined, undefined], selected: 0, storedWaterSips: 0 };
    saveInventory(inventory);
    expect(JSON.parse(records.get(KEY) ?? 'null')).toHaveProperty('storedWaterSips', 0);
    expect(loadInventory()).toEqual(inventory);
  });

  it('omits zero held contents and restores the same empty bottle', () => {
    let raw = '';
    vi.stubGlobal('localStorage', { getItem: () => raw, setItem: (_key: string, value: string) => { raw = value; } });
    const inventory: Inventory = { slots: [APPLE, undefined, { ...BOTTLE, remainingSips: 0 }, undefined], selected: 2 };
    saveInventory(inventory);
    expect(JSON.parse(raw).slots[2]).toEqual({ item: 'waterBottle', sourceId: BOTTLE.sourceId });
    expect(loadInventory()).toEqual(inventory);
  });

  it('defaults malformed water amounts independently without writing a repair', () => {
    for (const remainingSips of [undefined, null, -1, 13, 1.5, '9', Infinity]) {
      const raw = JSON.stringify({ slots: [APPLE, { ...BOTTLE, remainingSips }, BOTTLE, { item: 'soap', sourceId: BOTTLE.sourceId }], selected: 0, storedWaterSips: 12 });
      const writes = vi.fn();
      vi.stubGlobal('localStorage', { getItem: () => raw, setItem: writes });
      expect(loadInventory()).toEqual({ slots: [APPLE, { ...BOTTLE, remainingSips: 0 }, undefined, undefined], selected: 0 });
      expect(writes).not.toHaveBeenCalled();
    }
  });

  it('loads valid water and unrelated food beside a rejected source without repairing storage', () => {
    const raw = JSON.stringify({ slots: [APPLE, BOTTLE, { item: 'soap', sourceId: 'kitchen.fridge.apple' }, { item: 'burger' }], selected: 3, using: { slot: 3, elapsedMs: 400 } });
    const writes = vi.fn();
    vi.stubGlobal('localStorage', { getItem: () => raw, setItem: writes });
    expect(loadInventory()).toEqual({ slots: [APPLE, BOTTLE, undefined, { item: 'burger' }], selected: 3, using: { slot: 3, elapsedMs: 400 } });
    expect(writes).not.toHaveBeenCalled();
  });
});

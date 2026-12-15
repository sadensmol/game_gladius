import { afterEach, describe, expect, it, vi } from 'vitest';

import { advanceItemUse, startItemUse } from '../../inventory';
import { loadInventory, saveInventory } from '../../inventory-memory';

const KEY = 'gladius.inventory';
const PASTA = { item: 'pasta', sourceId: 'kitchen.fridge.pasta' } as const;
const PIE = { item: 'pie', sourceId: 'kitchen.stove.pie' } as const;
const TOWEL = { item: 'towel', sourceId: 'toilet.wardrobe.towel' } as const;
const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const CAKE_ENTRY = { item: 'cake', sourceId: 'kitchen.fridge.cake' } as const;

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('kitchen inventory memory', () => {
  it('loads and resaves pre-cake pasta pie and towel records without migrating identities or holes', () => {
    const raw = JSON.stringify({ slots: [PASTA, null, PIE, TOWEL], selected: 2 });
    const records = new Map([[KEY, raw], ['gladius.character', '{"age":8}'], ['gladius.language', 'ka'], ['gladius.settings', '{"music":false}']]);
    const writes = vi.fn((key: string, value: string) => { records.set(key, value); });
    vi.stubGlobal('localStorage', { getItem: (key: string) => records.get(key) ?? null, setItem: writes });
    const inventory = loadInventory();
    expect(inventory).toEqual({ slots: [PASTA, undefined, PIE, TOWEL], selected: 2 });
    expect(records.get(KEY)).toBe(raw);
    expect(writes).not.toHaveBeenCalled();
    saveInventory(inventory);
    expect(writes).toHaveBeenCalledTimes(1);
    expect(writes.mock.calls[0]?.[0]).toBe(KEY);
    expect(JSON.parse(records.get(KEY) ?? 'null')).toEqual({ slots: [PASTA, null, PIE, TOWEL], selected: 2 });
    expect([...records.entries()].filter(([key]) => key !== KEY)).toEqual([
      ['gladius.character', '{"age":8}'], ['gladius.language', 'ka'], ['gladius.settings', '{"music":false}'],
    ]);
  });

  it('preserves a pre-cake portion at 1499 milliseconds and completes only that original slot', () => {
    const jam = { item: 'jam', sourceId: 'kitchen.baseCabinet.jam' } as const;
    const raw = JSON.stringify({ slots: [null, jam, null, TOWEL], selected: 1, using: { slot: 1, elapsedMs: 1499 } });
    const writes = vi.fn();
    vi.stubGlobal('localStorage', { getItem: () => raw, setItem: writes });
    const inventory = loadInventory();
    expect(inventory).toEqual({ slots: [undefined, jam, undefined, TOWEL], selected: 1, using: { slot: 1, elapsedMs: 1499 } });
    expect(startItemUse(inventory)).toEqual(inventory);
    expect(advanceItemUse(inventory, 1)).toEqual({ slots: [undefined, undefined, undefined, TOWEL], selected: 1 });
    expect(writes).not.toHaveBeenCalled();
  });

  it('round trips selected cake and partial use at the same slot and resumes exactly once', () => {
    let raw = JSON.stringify({ slots: [PASTA, null, CAKE_ENTRY, PLATE], selected: 2, using: { slot: 2, elapsedMs: 400 } });
    const writes = vi.fn((_key: string, value: string) => { raw = value; });
    vi.stubGlobal('localStorage', { getItem: () => raw, setItem: writes });
    const inventory = loadInventory();
    expect(inventory).toEqual({ slots: [PASTA, undefined, CAKE_ENTRY, PLATE], selected: 2, using: { slot: 2, elapsedMs: 400 } });
    expect(writes).not.toHaveBeenCalled();
    saveInventory(inventory);
    const restored = loadInventory();
    expect(restored).toEqual(inventory);
    const almost = advanceItemUse(startItemUse(restored), 1099);
    expect(almost.using).toEqual({ slot: 2, elapsedMs: 1499 });
    const completed = advanceItemUse(almost, 1);
    expect(completed).toEqual({ slots: [PASTA, undefined, undefined, PLATE], selected: 2 });
    expect(advanceItemUse(completed, 1500)).toEqual(completed);
  });

  it('rejects duplicate or mismatched cake sources and invalid use without discarding valid neighbours', () => {
    const samples = [
      {
        raw: JSON.stringify({ slots: [CAKE_ENTRY, CAKE_ENTRY, { item: 'pasta', sourceId: 'kitchen.fridge.cake' }, PLATE], selected: 1 }),
        expected: { slots: [CAKE_ENTRY, undefined, undefined, PLATE] },
      },
      {
        raw: '{"slots":[{"item":"cake","sourceId":"kitchen.stove.pie"},{"item":"pasta","sourceId":"kitchen.fridge.pasta"},{"item":"cake","sourceId":"kitchen.fridge.cake"},null],"selected":2,"using":{"slot":2,"elapsedMs":1e400}}',
        expected: { slots: [undefined, PASTA, CAKE_ENTRY, undefined], selected: 2 },
      },
      {
        raw: JSON.stringify({ slots: [{ item: 'cake', sourceId: 'kitchen.fridge.pasta' }, PIE, null, CAKE_ENTRY], selected: 3, using: { slot: 3, elapsedMs: -1 } }),
        expected: { slots: [undefined, PIE, undefined, CAKE_ENTRY], selected: 3 },
      },
    ];
    for (const { raw, expected } of samples) {
      const writes = vi.fn();
      vi.stubGlobal('localStorage', { getItem: () => raw, setItem: writes });
      expect(loadInventory()).toEqual(expected);
      expect(writes).not.toHaveBeenCalled();
    }
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Inventory } from '../../inventory';
import { loadInventory, saveInventory } from '../../inventory-memory';

const KEY = 'gladius.inventory';
const INVENTORY: Inventory = {
  slots: [{ item: 'apple', sourceId: 'kitchen.fridge.apple' }, undefined, { item: 'burger' }, undefined],
  selected: 2, using: { slot: 2, elapsedMs: 400 },
};

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('inventory memory', () => {
  it('round trips indices selection and unfinished use without writing other choices', () => {
    const records = new Map<string, string>([['gladius.character', '{"age":8}'], ['gladius.language', 'en'], ['gladius.settings', '{"music":false}']]);
    const writes = vi.fn((key: string, value: string) => { records.set(key, value); });
    vi.stubGlobal('localStorage', { getItem: (key: string) => records.get(key) ?? null, setItem: writes });
    saveInventory(INVENTORY);
    expect(writes).toHaveBeenCalledTimes(1);
    expect(writes.mock.calls[0]?.[0]).toBe(KEY);
    expect(JSON.parse(records.get(KEY) ?? 'null')).toEqual({ ...INVENTORY, slots: [INVENTORY.slots[0], null, { item: 'burger' }, null] });
    expect(loadInventory()).toEqual(INVENTORY);
    expect([...records.entries()].filter(([key]) => key !== KEY)).toEqual([
      ['gladius.character', '{"age":8}'], ['gladius.language', 'en'], ['gladius.settings', '{"music":false}'],
    ]);
    expect(writes).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid and duplicate sources but keeps valid entries at their original indices without repairing storage', () => {
    const raw = JSON.stringify({ slots: [INVENTORY.slots[0], INVENTORY.slots[0], { item: 'kimono' }, { item: 'fries' }], selected: 2, using: { slot: 3, elapsedMs: -1 } });
    const writes = vi.fn();
    vi.stubGlobal('localStorage', { getItem: () => raw, setItem: writes });
    expect(loadInventory()).toEqual({ slots: [INVENTORY.slots[0], undefined, undefined, { item: 'fries' }] });
    expect(writes).not.toHaveBeenCalled();
  });

  it('rejects a mismatched source and nonfinite progress without losing unrelated food', () => {
    vi.stubGlobal('localStorage', { getItem: () => '{"slots":[{"item":"soap","sourceId":"kitchen.fridge.apple"},null,{"item":"burger"},null],"selected":2,"using":{"slot":2,"elapsedMs":1e400}}' });
    expect(loadInventory()).toEqual({ slots: [undefined, undefined, { item: 'burger' }, undefined], selected: 2 });
  });

  it('keeps in-memory possessions when a save is refused and follows the storage warning convention', () => {
    const warning = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    vi.stubGlobal('localStorage', { setItem: () => { throw new Error('quota exceeded'); } });
    expect(() => saveInventory(INVENTORY)).not.toThrow();
    expect(warning).toHaveBeenCalled();
    expect(INVENTORY.slots[2]).toEqual({ item: 'burger' });
    expect(INVENTORY.using).toEqual({ slot: 2, elapsedMs: 400 });
  });
});

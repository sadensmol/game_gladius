import { afterEach, describe, expect, it, vi } from 'vitest';

import { advanceItemUse } from '../../inventory';
import { loadInventory, saveInventory } from '../../inventory-memory';

const KEY = 'gladius.inventory';
const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const TOWEL = { item: 'towel', sourceId: 'toilet.wardrobe.towel' } as const;
const BRUSH = { item: 'toothbrush', sourceId: 'toilet.washCabinet.toothbrush' } as const;

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('household inventory memory', () => {
  it.each([
    { kind: 'dry', entry: TOWEL, remaining: 1600 },
    { kind: 'brush', entry: BRUSH, remaining: 2600 },
  ] as const)('round trips unfinished $kind without writes on load or offline progress', ({ kind, entry, remaining }) => {
    let raw = JSON.stringify({ slots: [PLATE, null, entry, null], selected: 2, using: { slot: 2, elapsedMs: 400, kind } });
    const writes = vi.fn((_key: string, value: string) => { raw = value; });
    vi.stubGlobal('localStorage', { getItem: () => raw, setItem: writes });
    const loaded = loadInventory();
    expect(loaded).toEqual({ slots: [PLATE, undefined, entry, undefined], selected: 2, using: { slot: 2, elapsedMs: 400, kind } });
    expect(writes).not.toHaveBeenCalled();
    saveInventory(loaded);
    expect(writes).toHaveBeenCalledWith(KEY, raw);
    const restored = loadInventory();
    expect(restored).toEqual(loaded);
    expect(advanceItemUse(restored, remaining)).toEqual({ slots: loaded.slots, selected: 2 });
  });

  it('rejects duplicate and mismatched toothbrush sources while preserving valid neighbours and selection', () => {
    const writes = vi.fn();
    vi.stubGlobal('localStorage', {
      getItem: () => JSON.stringify({ slots: [BRUSH, BRUSH, { ...BRUSH, sourceId: TOWEL.sourceId }, PLATE], selected: 0, using: { slot: 0, elapsedMs: 3000, kind: 'brush' } }),
      setItem: writes,
    });
    expect(loadInventory()).toEqual({ slots: [BRUSH, undefined, undefined, PLATE], selected: 0 });
    expect(writes).not.toHaveBeenCalled();
  });

  it('rejects household tags on food instead of silently resuming them as eating', () => {
    const cake = { item: 'cake', sourceId: 'kitchen.fridge.cake' };
    for (const kind of ['dry', 'brush', 'unknown']) {
      vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ slots: [cake, PLATE, TOWEL, null], selected: 0, using: { slot: 0, elapsedMs: 400, kind } }) });
      expect(loadInventory()).toEqual({ slots: [cake, PLATE, TOWEL, undefined], selected: 0 });
    }
  });
});

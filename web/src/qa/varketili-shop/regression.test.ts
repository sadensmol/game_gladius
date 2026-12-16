import { afterEach, describe, expect, it, vi } from 'vitest';

import { drinkWater, type Inventory, refillWaterBottle, returnItem, takeItem } from '../../inventory';
import { loadInventory, saveInventory } from '../../inventory-memory';
import { ITEM_SOURCES, matchesItemSource } from '../../item-sources';

const WATER = { item: 'waterBottle', sourceId: 'varketiliShop.water', remainingSips: 5 } as const;
const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const SOAP = { item: 'soap', sourceId: 'toilet.washCabinet.soap' } as const;
const SHOP_SOAP = { item: 'soap', sourceId: 'varketiliShop.soap' } as const;
const TOWEL = { item: 'towel', sourceId: 'toilet.wardrobe.towel' } as const;
const BRUSH = { item: 'toothbrush', sourceId: 'toilet.washCabinet.toothbrush' } as const;

function records(record: unknown): Map<string, string> {
  const stored = new Map([['gladius.inventory', typeof record === 'string' ? record : JSON.stringify(record)]]);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => { stored.set(key, value); },
  });
  return stored;
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('canonical shop source regressions', () => {
  it('accepts only exact shop item-source pairs and preserves household defaults', () => {
    const pairs = [
      ['waterBottle', 'varketiliShop.water'], ['apple', 'varketiliShop.apple'],
      ['cookies', 'varketiliShop.cookies'], ['soap', 'varketiliShop.soap'],
    ] as const;
    for (const [item, source] of pairs) {
      for (const [candidate] of pairs) expect(matchesItemSource(candidate, source)).toBe(candidate === item);
      for (const invalid of [`${source}.extra`, source.replace('varketiliShop.', 'otherShop.'), 'varketiliShop.']) {
        expect(matchesItemSource(item, invalid)).toBe(false);
      }
    }
    expect(ITEM_SOURCES.waterBottle).toBe('kitchen.fridge.waterBottle');
    expect(matchesItemSource('waterBottle', 'kitchen.fridge.waterBottle')).toBe(true);
    expect(matchesItemSource('apple', 'kitchen.fridge.apple')).toBe(true);
    expect(matchesItemSource('cookies', 'bedroom.bedsideTable.cookies')).toBe(true);
    expect(matchesItemSource('soap', 'toilet.washCabinet.soap')).toBe(true);
  });

  it('round trips canonical amounts and the independent kitchen cache without changing slots', () => {
    for (const remainingSips of [0, 1, 5, 12]) {
      const bottle = { ...WATER, remainingSips };
      const stored = records({ slots: [null, bottle, SOAP, null], selected: 1, storedWaterSips: 5 });
      const before = stored.get('gladius.inventory');
      const expected: Inventory = { slots: [undefined, bottle, SOAP, undefined], selected: 1, storedWaterSips: 5 };
      expect(loadInventory()).toEqual(expected);
      expect(stored.get('gladius.inventory')).toBe(before);
      saveInventory(expected);
      expect(JSON.parse(stored.get('gladius.inventory') ?? 'null')).toEqual({
        slots: [null, { item: 'waterBottle', sourceId: 'varketiliShop.water', ...(remainingSips === 0 ? {} : { remainingSips }) }, SOAP, null],
        selected: 1, storedWaterSips: 5,
      });
      expect(loadInventory()).toEqual(expected);
    }
  });

  it('decodes missing and invalid held amounts to zero without refilling or repairing storage', () => {
    for (const amount of ['', ',"remainingSips":null', ',"remainingSips":-1', ',"remainingSips":13', ',"remainingSips":1.5', ',"remainingSips":"12"', ',"remainingSips":1e400']) {
      const raw = `{"slots":[{"item":"waterBottle","sourceId":"varketiliShop.water"${amount}},null,{"item":"apple","sourceId":"kitchen.fridge.apple"},null],"selected":0,"storedWaterSips":5}`;
      const stored = records(raw);
      expect(loadInventory()).toEqual({ slots: [{ ...WATER, remainingSips: 0 }, undefined, APPLE, undefined], selected: 0, storedWaterSips: 5 });
      expect(stored.get('gladius.inventory')).toBe(raw);
    }
  });

  it('rejects alias missing mismatched and unknown sources independently of valid brush use', () => {
    for (const invalid of [
      { item: 'water', sourceId: 'varketiliShop.water' },
      { item: 'waterBottle', remainingSips: 12 },
      { ...WATER, sourceId: 'varketiliShop.apple' },
      { ...WATER, sourceId: 'varketiliShop.water.extra' },
      { item: 'soap', sourceId: 'varketiliShop.water' },
    ]) {
      const stored = records({ slots: [invalid, WATER, BRUSH, null], selected: 2,
        using: { slot: 2, elapsedMs: 500, kind: 'brush' }, storedWaterSips: 5 });
      const before = stored.get('gladius.inventory');
      expect(loadInventory()).toEqual({ slots: [undefined, WATER, BRUSH, undefined], selected: 2,
        using: { slot: 2, elapsedMs: 500, kind: 'brush' }, storedWaterSips: 5 });
      expect(stored.get('gladius.inventory')).toBe(before);
    }
  });

  it('keeps the first exact bottle source and dry progress when a duplicate claims full contents', () => {
    const stored = records({ slots: [WATER, { ...WATER, remainingSips: 12 }, TOWEL, SOAP], selected: 2,
      using: { slot: 2, elapsedMs: 500, kind: 'dry' }, storedWaterSips: 5 });
    const before = stored.get('gladius.inventory');
    expect(loadInventory()).toEqual({ slots: [WATER, undefined, TOWEL, SOAP], selected: 2,
      using: { slot: 2, elapsedMs: 500, kind: 'dry' }, storedWaterSips: 5 });
    expect(stored.get('gladius.inventory')).toBe(before);
  });

  it('takes a complete partial shop entry without consuming the kitchen returned quantity', () => {
    const inventory: Inventory = { slots: [undefined, APPLE, undefined, undefined], selected: 1, storedWaterSips: 3 };
    expect(takeItem(inventory, WATER)).toEqual({ outcome: 'taken',
      inventory: { slots: [WATER, APPLE, undefined, undefined], selected: 0, storedWaterSips: 3 } });
    expect(inventory).toEqual({ slots: [undefined, APPLE, undefined, undefined], selected: 1, storedWaterSips: 3 });
  });

  it('refuses duplicate full and household-busy acquisitions without refilling or replacing state', () => {
    const duplicate: Inventory = { slots: [WATER, APPLE, undefined, undefined], selected: 1, storedWaterSips: 5 };
    const full: Inventory = { slots: [APPLE, SOAP, TOWEL, BRUSH], selected: 2, storedWaterSips: 5 };
    const busy: Inventory = { slots: [WATER, TOWEL, SHOP_SOAP, undefined], selected: 1,
      using: { slot: 1, elapsedMs: 500, kind: 'dry' }, storedWaterSips: 5 };
    for (const [inventory, outcome] of [[duplicate, 'alreadyHeld'], [full, 'full'], [busy, 'busy']] as const) {
      const result = takeItem(inventory, { ...WATER, remainingSips: 12 });
      expect(result.outcome).toBe(outcome);
      expect(result.inventory).toBe(inventory);
    }
    expect(duplicate.slots[0]).toEqual(WATER);
    expect(busy.using).toEqual({ slot: 1, elapsedMs: 500, kind: 'dry' });
  });

  it('returns only ordinary shop soap and refuses every shop-water quantity without changing the cache', () => {
    for (const remainingSips of [0, 5, 12]) {
      const bottle = { ...WATER, remainingSips };
      const inventory: Inventory = { slots: [bottle, SOAP, SHOP_SOAP, APPLE], selected: 1, storedWaterSips: 5 };
      expect(returnItem(inventory, 'varketiliShop.water')).toBe(inventory);
      expect(returnItem(inventory, 'varketiliShop.soap')).toEqual({ slots: [bottle, SOAP, undefined, APPLE], selected: 1, storedWaterSips: 5 });
      expect(inventory.slots).toEqual([bottle, SOAP, SHOP_SOAP, APPLE]);
    }
  });

  it('drinks and explicitly refills one source while retaining the other bottle and selection', () => {
    const kitchen = { item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', remainingSips: 1 } as const;
    const inventory: Inventory = { slots: [kitchen, WATER, SOAP, undefined], selected: 2 };
    const drank = drinkWater(inventory, 1);
    expect(drank).toEqual({ outcome: 'drank', inventory: { slots: [kitchen, { ...WATER, remainingSips: 4 }, SOAP, undefined], selected: 2 } });
    expect(refillWaterBottle(drank.inventory, 1)).toEqual({ slots: [kitchen, { ...WATER, remainingSips: 12 }, SOAP, undefined], selected: 2 });
    expect(inventory.slots[1]).toEqual(WATER);
  });

  it('keeps dry and brush use with shop water through saves and blocked ordinary returns', () => {
    for (const [entry, kind] of [[TOWEL, 'dry'], [BRUSH, 'brush']] as const) {
      const inventory: Inventory = { slots: [WATER, entry, SHOP_SOAP, undefined], selected: 1,
        using: { slot: 1, elapsedMs: 500, kind }, storedWaterSips: 3 };
      records(inventory);
      expect(loadInventory()).toEqual(inventory);
      saveInventory(inventory);
      expect(loadInventory()).toEqual(inventory);
      expect(returnItem(inventory, 'varketiliShop.soap')).toBe(inventory);
      expect(drinkWater(inventory, 0)).toEqual({ outcome: 'busy', inventory });
    }
  });
});

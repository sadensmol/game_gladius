import { describe, expect, it, afterEach, vi } from 'vitest';
import { advanceItemUse, emptyInventory, type Inventory, type InventoryEntry, returnItem, selectInventorySlot, startItemUse, takeItem, startHouseholdUse } from './inventory';
import { TEXTS } from './texts';
import { loadInventory, saveInventory } from './inventory-memory';
import { DISHES, type Order, takeNext } from './mcdonalds-order';
import { APPLE, PHONE, PLATE, readSaved } from './test-support/scene-helpers';

vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class { constructor(_config?: unknown) {} },
}));

describe('rules', () => {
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
});

describe('memory', () => {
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
});

describe('kitchen-memory', () => {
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
});

describe('takeaway', () => {
describe('inventory takeaway', () => {
  it('takes exactly the first served portion and can consume it through the common use path', () => {
    const order: Order = { step: 'served', tray: ['burger', 'fries'], eating: undefined };
    const result = takeNext(order);
    expect(result).toEqual({ dish: 'burger', order: { step: 'served', tray: ['fries'], eating: undefined } });
    expect(order.tray).toEqual(['burger', 'fries']);
    const accepted = takeItem(emptyInventory(), { item: 'burger' });
    expect(accepted.outcome).toBe('taken');
    expect(advanceItemUse(startItemUse(accepted.inventory), 1500).slots).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('takes the last portion once and leaves no order to take twice', () => {
    const result = takeNext({ step: 'served', tray: ['applePie'], eating: undefined });
    expect(result).toEqual({ dish: 'applePie', order: { step: 'none' } });
    expect(takeNext(result.order)).toEqual({ order: { step: 'none' } });
  });

  it('fits four of six portions and leaves the two refused portions on the tray', () => {
    let order: Order = { step: 'served', tray: DISHES, eating: undefined };
    let inventory: Inventory = emptyInventory();
    for (let tap = 0; tap < 6; tap += 1) {
      const candidate = takeNext(order);
      expect(candidate.dish).toBeDefined();
      if (candidate.dish === undefined) return;
      const accepted = takeItem(inventory, { item: candidate.dish });
      expect(accepted.outcome).toBe(tap < 4 ? 'taken' : 'full');
      if (accepted.outcome === 'taken') { inventory = accepted.inventory; order = candidate.order; }
    }
    expect(inventory.slots.map((entry) => entry?.item)).toEqual(['burger', 'fries', 'nuggets', 'cola']);
    expect(order).toEqual({ step: 'served', tray: ['iceCream', 'applePie'], eating: undefined });
  });
});
});

describe('rules', () => {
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
});

describe('memory', () => {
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
});

describe('memory-texts', () => {
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('phone device records and language', () => {
  it('round trips a selected phone in a mixed save without adding viewer state', () => {
    const saved = { slots: [PLATE, null, PHONE, APPLE], selected: 2 };
    const inventory = readSaved(saved);
    expect(inventory).toEqual({ slots: [PLATE, undefined, PHONE, APPLE], selected: 2 });
    const writes = new Map<string, string>();
    vi.stubGlobal('localStorage', { setItem: (key: string, value: string) => writes.set(key, value), getItem: (key: string) => writes.get(key) ?? null });
    saveInventory(inventory);
    expect([...writes.keys()]).toEqual(['gladius.inventory']);
    expect(JSON.parse(writes.get('gladius.inventory') ?? 'null')).toEqual(saved);
    expect(loadInventory()).toEqual(inventory);
  });

  it('rejects duplicate and mismatched phone sources locally while preserving valid phone and food progress', () => {
    expect(readSaved({ slots: [PHONE, PHONE, { ...PHONE, sourceId: APPLE.sourceId }, APPLE], selected: 3, using: { slot: 3, elapsedMs: 400 } })).toEqual({
      slots: [PHONE, undefined, undefined, APPLE], selected: 3, using: { slot: 3, elapsedMs: 400 },
    });
    expect(readSaved({ slots: [PLATE, null, PHONE, APPLE], selected: 2, using: { slot: 2, elapsedMs: 400 } })).toEqual({
      slots: [PLATE, undefined, PHONE, APPLE], selected: 2,
    });
  });

  it('provides phone name and viewer actions in all four languages', () => {
    for (const language of ['ka', 'ru', 'uk', 'en'] as const) {
      const texts = TEXTS[language];
      expect(texts.inventory.items).toHaveProperty('phone', expect.stringMatching(/\S/));
      expect(texts).toHaveProperty('phone', { title: expect.stringMatching(/\S/), use: expect.stringMatching(/\S/), next: expect.stringMatching(/\S/) });
      if (language !== 'en') expect(Reflect.get(texts.inventory.items, 'phone')).not.toBe('Phone');
    }
  });

  it('provides a localized close-phone refusal instead of an absent notice', () => {
    for (const language of ['ka', 'ru', 'uk', 'en'] as const) {
      expect(TEXTS[language].notices).toHaveProperty('closePhone', expect.stringMatching(/\S/));
      if (language !== 'en') expect(Reflect.get(TEXTS[language].notices, 'closePhone')).not.toBe(Reflect.get(TEXTS.en.notices, 'closePhone'));
    }
  });
});
});

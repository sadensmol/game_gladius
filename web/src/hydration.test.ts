import { describe, expect, it, afterEach, vi } from 'vitest';
import { advanceItemUse, drinkWater, type Inventory, refillWaterBottle, returnItem, selectInventorySlot, takeItem } from './inventory';
import { loadInventory, saveInventory } from './inventory-memory';
import { advanceTrainingHydration, newTrainingHydration, recordTrainingSip, type TrainingHydration } from './hydration';

describe('bottle', () => {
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
});

describe('memory', () => {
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
});

describe('timing', () => {
describe('eligible training hydration', () => {
  it('credits three actual sips and starts the next interval with no prepaid water', () => {
    const state = recordTrainingSip(recordTrainingSip(recordTrainingSip(newTrainingHydration())));
    expect(state).toEqual({ phase: 'training', elapsedMs: 0, sips: 3 });
    expect(advanceTrainingHydration(state, 12000)).toEqual({ state: { phase: 'training', elapsedMs: 0, sips: 0 }, missedMs: 0, becameUnwell: false });
  });

  it('caps excess drinks so they cannot pay for a later interval', () => {
    let state = newTrainingHydration();
    for (let sip = 0; sip < 6; sip += 1) state = recordTrainingSip(state);
    expect(advanceTrainingHydration(state, 24000)).toEqual({ state: { phase: 'recovering', remainingMs: 3000, sips: 0 }, missedMs: 0, becameUnwell: true });
  });

  it('becomes unwell exactly at twelve eligible minutes without any water', () => {
    expect(advanceTrainingHydration({ phase: 'training', elapsedMs: 11999, sips: 0 }, 1)).toEqual({
      state: { phase: 'recovering', remainingMs: 3000, sips: 0 }, missedMs: 0, becameUnwell: true,
    });
  });

  it('rejects two sips at the deadline and assigns a late sip to recovery', () => {
    const due = advanceTrainingHydration({ phase: 'training', elapsedMs: 11999.5, sips: 2 }, 0.5);
    expect(due).toEqual({ state: { phase: 'recovering', remainingMs: 3000, sips: 0 }, missedMs: 0, becameUnwell: true });
    expect(recordTrainingSip(due.state)).toEqual({ phase: 'recovering', remainingMs: 3000, sips: 1 });
  });

  it('misses three minutes then resumes with recovery drinks but no early release', () => {
    const resting: TrainingHydration = { phase: 'recovering', remainingMs: 3000, sips: 0 };
    const drank = recordTrainingSip(resting);
    expect(drank).toEqual({ phase: 'recovering', remainingMs: 3000, sips: 1 });
    const almost = advanceTrainingHydration(drank, 2999);
    expect(almost).toEqual({ state: { phase: 'recovering', remainingMs: 1, sips: 1 }, missedMs: 2999, becameUnwell: false });
    expect(advanceTrainingHydration(almost.state, 1)).toEqual({ state: { phase: 'training', elapsedMs: 0, sips: 1 }, missedMs: 1, becameUnwell: false });
  });

  it('accounts for recovery overlap and subsequent intervals in a large duration', () => {
    expect(advanceTrainingHydration(newTrainingHydration(), 31000)).toEqual({
      state: { phase: 'training', elapsedMs: 1000, sips: 0 }, missedMs: 6000, becameUnwell: true,
    });
  });
});
});

describe('returned-water-memory', () => {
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
});

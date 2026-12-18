import type { Dish } from './mcdonalds-order';
import type { ItemPart } from './scenes/storage';
import { EATING_MS } from './mcdonalds-order';
import { isFood } from './scenes/eating';

export type InventoryItem = ItemPart | Dish;

export type InventorySlot = 0 | 1 | 2 | 3;

export type HouseholdActivity = 'dry' | 'brush';

export const WATER_BOTTLE_SIPS = 12;

export type WaterBottleSource = 'kitchen.fridge.waterBottle' | 'varketiliShop.water';

export type WaterBottleEntry = {
  readonly item: 'waterBottle';
  readonly sourceId: WaterBottleSource;
  readonly remainingSips: number;
};

export type InventoryEntry = WaterBottleEntry | {
  readonly item: Exclude<InventoryItem, 'waterBottle'>;
  readonly sourceId?: string;
};

export type Inventory = {
  readonly slots: readonly [
    InventoryEntry | undefined,
    InventoryEntry | undefined,
    InventoryEntry | undefined,
    InventoryEntry | undefined,
  ];
  readonly selected?: InventorySlot;
  readonly using?: { readonly slot: InventorySlot; readonly elapsedMs: number; readonly kind?: HouseholdActivity };
  readonly storedWaterSips?: number;
};

export type InventoryTakeResult = {
  readonly inventory: Inventory;
  readonly outcome: 'taken' | 'full' | 'alreadyHeld' | 'busy';
};

export type InventoryDrinkResult = {
  readonly inventory: Inventory;
  readonly outcome: 'drank' | 'empty' | 'notWater' | 'busy';
};

export function drinkWater(inventory: Inventory, slot: InventorySlot): InventoryDrinkResult {
  if (inventory.using !== undefined) return { inventory, outcome: 'busy' };
  const entry = inventory.slots[slot];
  if (entry?.item !== 'waterBottle') return { inventory, outcome: 'notWater' };
  if (entry.remainingSips <= 0) return { inventory, outcome: 'empty' };
  const slots: [InventoryEntry | undefined, InventoryEntry | undefined, InventoryEntry | undefined, InventoryEntry | undefined] = [...inventory.slots];
  slots[slot] = { ...entry, remainingSips: entry.remainingSips - 1 };
  return { inventory: { ...inventory, slots }, outcome: 'drank' };
}

export function refillWaterBottle(inventory: Inventory, slot: InventorySlot): Inventory {
  if (inventory.using !== undefined) return inventory;
  const entry = inventory.slots[slot];
  if (entry?.item !== 'waterBottle' || entry.remainingSips === WATER_BOTTLE_SIPS) return inventory;
  const slots: [InventoryEntry | undefined, InventoryEntry | undefined, InventoryEntry | undefined, InventoryEntry | undefined] = [...inventory.slots];
  slots[slot] = { ...entry, remainingSips: WATER_BOTTLE_SIPS };
  return { ...inventory, slots };
}

export function emptyInventory(): Inventory {
  return { slots: [undefined, undefined, undefined, undefined] };
}

export function takeItem(inventory: Inventory, entry: InventoryEntry): InventoryTakeResult {
  if (inventory.using !== undefined) return { inventory, outcome: 'busy' };
  if (entry.sourceId !== undefined && inventory.slots.some((held) => held?.sourceId === entry.sourceId)) {
    return { inventory, outcome: 'alreadyHeld' };
  }
  const slot = ([0, 1, 2, 3] as const).find((index) => inventory.slots[index] === undefined);
  if (slot === undefined) return { inventory, outcome: 'full' };
  const next: [InventoryEntry | undefined, InventoryEntry | undefined, InventoryEntry | undefined, InventoryEntry | undefined] = [...inventory.slots];
  if (entry.item === 'waterBottle' && entry.sourceId === 'kitchen.fridge.waterBottle') {
    next[slot] = { ...entry, remainingSips: inventory.storedWaterSips ?? entry.remainingSips };
    const { storedWaterSips: _stored, ...retained } = inventory;
    return { inventory: { ...retained, slots: next, selected: slot }, outcome: 'taken' };
  }
  next[slot] = entry;
  return { inventory: { ...inventory, slots: next, selected: slot }, outcome: 'taken' };
}

export function selectInventorySlot(inventory: Inventory, slot: InventorySlot): Inventory {
  if (inventory.using !== undefined) return inventory;
  if (inventory.slots[slot] !== undefined) return { ...inventory, selected: slot };
  const { selected: _selected, ...retained } = inventory;
  return retained;
}

export function returnItem(inventory: Inventory, sourceId: string): Inventory {
  if (inventory.using !== undefined) return inventory;
  const slot = ([0, 1, 2, 3] as const).find((index) => inventory.slots[index]?.sourceId === sourceId);
  if (slot === undefined) return inventory;
  const slots: [InventoryEntry | undefined, InventoryEntry | undefined, InventoryEntry | undefined, InventoryEntry | undefined] = [...inventory.slots];
  const entry = slots[slot];
  if (entry?.item === 'waterBottle' && entry.sourceId !== 'kitchen.fridge.waterBottle') return inventory;
  slots[slot] = undefined;
  if (entry?.item === 'waterBottle' && entry.sourceId === 'kitchen.fridge.waterBottle') {
    const { storedWaterSips: _stored, ...retained } = inventory;
    return { ...retained, slots, ...(entry.remainingSips === WATER_BOTTLE_SIPS ? {} : { storedWaterSips: entry.remainingSips }) };
  }
  return { ...inventory, slots };
}

export function startItemUse(inventory: Inventory): Inventory {
  if (inventory.using !== undefined || inventory.selected === undefined) return inventory;
  const entry = inventory.slots[inventory.selected];
  return entry !== undefined && isFood(entry.item)
    ? { ...inventory, using: { slot: inventory.selected, elapsedMs: 0 } }
    : inventory;
}

export function startHouseholdUse(inventory: Inventory, activity: HouseholdActivity): Inventory {
  if (inventory.using !== undefined || inventory.selected === undefined) return inventory;
  return inventory.slots[inventory.selected]?.item === (activity === 'dry' ? 'towel' : 'toothbrush')
    ? { ...inventory, using: { slot: inventory.selected, elapsedMs: 0, kind: activity } }
    : inventory;
}

export function advanceItemUse(inventory: Inventory, deltaMs: number): Inventory {
  if (inventory.using === undefined || !Number.isFinite(deltaMs) || deltaMs <= 0) return inventory;
  const elapsedMs = inventory.using.elapsedMs + deltaMs;
  if (elapsedMs < (inventory.using.kind === 'dry' ? 2000 : inventory.using.kind === 'brush' ? 3000 : EATING_MS)) {
    return { ...inventory, using: { ...inventory.using, elapsedMs } };
  }
  const { using: _using, ...retained } = inventory;
  if (inventory.using.kind !== undefined) return retained;
  const slots: [InventoryEntry | undefined, InventoryEntry | undefined, InventoryEntry | undefined, InventoryEntry | undefined] = [...inventory.slots];
  slots[inventory.using.slot] = undefined;
  return { ...retained, slots };
}

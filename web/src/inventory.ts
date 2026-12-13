import type { Dish } from './mcdonalds-order';
import type { ItemPart } from './scenes/storage';
import { EATING_MS } from './mcdonalds-order';
import { isFood } from './scenes/eating';

export type InventoryItem = ItemPart | Dish;

export type InventorySlot = 0 | 1 | 2 | 3;

export type WaterBottleEntry = {
  readonly item: 'waterBottle';
  readonly sourceId: 'kitchen.fridge.waterBottle';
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
  readonly using?: { readonly slot: InventorySlot; readonly elapsedMs: number };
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

export function drinkWater(inventory: Inventory, _slot: InventorySlot): InventoryDrinkResult {
  return { inventory, outcome: 'notWater' };
}

export function refillWaterBottle(inventory: Inventory, _slot: InventorySlot): Inventory {
  return inventory;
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
  next[slot] = entry;
  return { inventory: { slots: next, selected: slot }, outcome: 'taken' };
}

export function selectInventorySlot(inventory: Inventory, slot: InventorySlot): Inventory {
  if (inventory.using !== undefined) return inventory;
  return inventory.slots[slot] === undefined ? { slots: inventory.slots } : { ...inventory, selected: slot };
}

export function returnItem(inventory: Inventory, sourceId: string): Inventory {
  if (inventory.using !== undefined) return inventory;
  const slot = ([0, 1, 2, 3] as const).find((index) => inventory.slots[index]?.sourceId === sourceId);
  if (slot === undefined) return inventory;
  const slots: [InventoryEntry | undefined, InventoryEntry | undefined, InventoryEntry | undefined, InventoryEntry | undefined] = [...inventory.slots];
  slots[slot] = undefined;
  return { slots, ...(inventory.selected === undefined ? {} : { selected: inventory.selected }) };
}

export function startItemUse(inventory: Inventory): Inventory {
  if (inventory.using !== undefined || inventory.selected === undefined) return inventory;
  const entry = inventory.slots[inventory.selected];
  return entry !== undefined && isFood(entry.item)
    ? { ...inventory, using: { slot: inventory.selected, elapsedMs: 0 } }
    : inventory;
}

export function advanceItemUse(inventory: Inventory, deltaMs: number): Inventory {
  if (inventory.using === undefined || !Number.isFinite(deltaMs) || deltaMs <= 0) return inventory;
  const elapsedMs = inventory.using.elapsedMs + deltaMs;
  if (elapsedMs < EATING_MS) return { ...inventory, using: { ...inventory.using, elapsedMs } };
  const slots: [InventoryEntry | undefined, InventoryEntry | undefined, InventoryEntry | undefined, InventoryEntry | undefined] = [...inventory.slots];
  slots[inventory.using.slot] = undefined;
  return { slots, ...(inventory.selected === undefined ? {} : { selected: inventory.selected }) };
}

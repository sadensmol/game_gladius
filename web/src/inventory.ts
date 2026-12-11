import type { Dish } from './mcdonalds-order';
import type { ItemPart } from './scenes/storage';

export type InventoryItem = ItemPart | Dish;

export type InventorySlot = 0 | 1 | 2 | 3;

export type InventoryEntry = {
  readonly item: InventoryItem;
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
};

export type InventoryTakeResult = {
  readonly inventory: Inventory;
  readonly outcome: 'taken' | 'full' | 'alreadyHeld' | 'busy';
};

export function emptyInventory(): Inventory {
  return { slots: [undefined, undefined, undefined, undefined] };
}

export function takeItem(inventory: Inventory, _entry: InventoryEntry): InventoryTakeResult {
  return { inventory, outcome: 'full' };
}

export function selectInventorySlot(inventory: Inventory, _slot: InventorySlot): Inventory {
  return inventory;
}

export function returnItem(inventory: Inventory, _sourceId: string): Inventory {
  return inventory;
}

export function startItemUse(inventory: Inventory): Inventory {
  return inventory;
}

export function advanceItemUse(inventory: Inventory, _deltaMs: number): Inventory {
  return inventory;
}

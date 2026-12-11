import type { Inventory } from './inventory';

export function loadInventory(): Inventory {
  return { slots: [undefined, undefined, undefined, undefined] };
}

export function saveInventory(_inventory: Inventory): void {}

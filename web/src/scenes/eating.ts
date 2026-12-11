import { DISHES, EATING_MS } from '../mcdonalds-order';
import type { InventoryItem } from '../inventory';

const FOODS = ['apple', 'milk', 'cookies', 'jam', 'pie', 'cake', 'cookedPasta', ...DISHES] as const satisfies readonly InventoryItem[];

export type Food = (typeof FOODS)[number];

// what is left just before the food is gone
const LAST_BITE_SHARE = 0.2;

export function isFood(item: InventoryItem): item is Food {
  return FOODS.some((food) => food === item);
}

// of its width and height
export function leftShare(eatenMs: number): number {
  return 1 - (1 - LAST_BITE_SHARE) * (eatenMs / EATING_MS);
}

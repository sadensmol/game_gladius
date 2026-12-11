import { EATING_MS } from '../mcdonalds-order';
import type { ItemPart } from './storage';

const FOODS = ['apple', 'milk', 'cookies', 'jam', 'pie', 'cookedPasta'] as const satisfies readonly ItemPart[];

export type Food = (typeof FOODS)[number];

// what is left just before the food is gone
const LAST_BITE_SHARE = 0.2;

export function isFood(item: ItemPart): item is Food {
  return FOODS.some((food) => food === item);
}

// of its width and height
export function leftShare(eatenMs: number): number {
  return 1 - (1 - LAST_BITE_SHARE) * (eatenMs / EATING_MS);
}

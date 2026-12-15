import { MINUTE_MS } from '../game-clock';
import type { ItemPart } from './storage';

export type Dish = Extract<ItemPart, 'pie' | 'cookedPasta'>;

// what is on the stove, also while the character is in another room
export type Cooking = {
  readonly dish: Dish;
  // of GameClock.totalMs()
  readonly startedMs: number;
  readonly rebaseMs?: number;
};

export const COOKING_MS = 3 * MINUTE_MS;

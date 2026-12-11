import { DISH_APPLE_PIE, DISH_BURGER, DISH_COLA, DISH_FRIES, DISH_ICE_CREAM, DISH_NUGGETS } from '../assets';
import type { Dish } from '../mcdonalds-order';

export const DISH_PICTURES: Readonly<Record<Dish, { readonly key: string; readonly url: string }>> = {
  burger: DISH_BURGER,
  fries: DISH_FRIES,
  nuggets: DISH_NUGGETS,
  cola: DISH_COLA,
  iceCream: DISH_ICE_CREAM,
  applePie: DISH_APPLE_PIE,
};

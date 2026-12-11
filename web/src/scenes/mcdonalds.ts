import {
  DISH_APPLE_PIE,
  DISH_BURGER,
  DISH_COLA,
  DISH_FRIES,
  DISH_ICE_CREAM,
  DISH_NUGGETS,
} from '../assets';
import type { Dish } from '../mcdonalds-order';
import type { Box } from './room-geometry';

export type McDonaldsLayout = {
  readonly wallpaper: Box;
  readonly floor: Box;
  readonly counter: Box;
  readonly table: Box;
  readonly leftDoor: Box;
};

type Picture = { readonly key: string; readonly url: string };

export const DISH_PICTURES: Readonly<Record<Dish, Picture>> = {
  burger: DISH_BURGER,
  fries: DISH_FRIES,
  nuggets: DISH_NUGGETS,
  cola: DISH_COLA,
  iceCream: DISH_ICE_CREAM,
  applePie: DISH_APPLE_PIE,
};

const NO_BOX: Box = { x: 0, y: 0, width: 0, height: 0 };

// in window pixels
export function mcdonaldsLayout(_width: number, _height: number): McDonaldsLayout {
  return { wallpaper: NO_BOX, floor: NO_BOX, counter: NO_BOX, table: NO_BOX, leftDoor: NO_BOX };
}

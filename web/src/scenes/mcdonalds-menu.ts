import type { Dish } from '../mcdonalds-order';
import type { Box } from './room-geometry';

export type MenuLayout = {
  readonly board: Box;
  readonly dishes: Readonly<Record<Dish, Box>>;
  readonly order: Box;
  readonly close: Box;
};

const NO_BOX: Box = { x: 0, y: 0, width: 0, height: 0 };

// in window pixels
export function menuLayout(_width: number, _height: number): MenuLayout {
  return {
    board: NO_BOX,
    dishes: { burger: NO_BOX, fries: NO_BOX, nuggets: NO_BOX, cola: NO_BOX, iceCream: NO_BOX, applePie: NO_BOX },
    order: NO_BOX,
    close: NO_BOX,
  };
}

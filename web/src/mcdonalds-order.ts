export const DISHES = ['burger', 'fries', 'nuggets', 'cola', 'iceCream', 'applePie'] as const;

export type Dish = (typeof DISHES)[number];

// in real time, like each ms below: the speed of the game clock does not change it
export const COOKING_MS = 10_000;
export const EATING_MS = 1_500;

export type Order =
  | { readonly step: 'none' }
  | { readonly step: 'choosing'; readonly dishes: readonly Dish[] }
  | { readonly step: 'cooking'; readonly dishes: readonly Dish[]; readonly leftMs: number }
  // a dish that the character eats is no longer on the tray
  | { readonly step: 'served'; readonly tray: readonly Dish[]; readonly eating: { readonly dish: Dish; readonly ms: number } | undefined };

export const NO_ORDER: Order = { step: 'none' };

export function openMenu(order: Order): Order {
  return order;
}

export function closeMenu(order: Order): Order {
  return order;
}

export function toggleDish(order: Order, _dish: Dish): Order {
  return order;
}

export function placeOrder(order: Order): Order {
  return order;
}

export function eatNext(order: Order): Order {
  return order;
}

export function passTime(order: Order, _ms: number): Order {
  return order;
}

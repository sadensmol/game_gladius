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
  return order.step === 'none' ? { step: 'choosing', dishes: [] } : order;
}

export function closeMenu(order: Order): Order {
  return order.step === 'choosing' ? NO_ORDER : order;
}

export function toggleDish(order: Order, dish: Dish): Order {
  if (order.step !== 'choosing') {
    return order;
  }
  const { dishes } = order;
  return { step: 'choosing', dishes: dishes.includes(dish) ? dishes.filter((chosen) => chosen !== dish) : [...dishes, dish] };
}

export function placeOrder(order: Order): Order {
  return order.step === 'choosing' && order.dishes.length > 0 ? { step: 'cooking', dishes: order.dishes, leftMs: COOKING_MS } : order;
}

export function eatNext(order: Order): Order {
  if (order.step !== 'served' || order.eating !== undefined) {
    return order;
  }
  const [dish, ...tray] = order.tray;
  return dish === undefined ? order : { step: 'served', tray, eating: { dish, ms: 0 } };
}

export function takeNext(order: Order): { readonly order: Order; readonly dish?: Dish } {
  if (order.step !== 'served' || order.eating !== undefined) return { order };
  const [dish, ...tray] = order.tray;
  if (dish === undefined) return { order };
  return { dish, order: tray.length === 0 ? NO_ORDER : { step: 'served', tray, eating: undefined } };
}

export function passTime(order: Order, ms: number): Order {
  if (order.step === 'cooking') {
    const leftMs = order.leftMs - ms;
    return leftMs > 0 ? { ...order, leftMs } : { step: 'served', tray: order.dishes, eating: undefined };
  }
  if (order.step === 'served' && order.eating !== undefined) {
    const eating = { ...order.eating, ms: order.eating.ms + ms };
    if (eating.ms < EATING_MS) {
      return { ...order, eating };
    }
    return order.tray.length > 0 ? { ...order, eating: undefined } : NO_ORDER;
  }
  return order;
}

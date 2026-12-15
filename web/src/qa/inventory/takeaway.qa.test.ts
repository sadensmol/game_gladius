import { describe, expect, it } from 'vitest';

import { advanceItemUse, emptyInventory, type Inventory, startItemUse, takeItem } from '../../inventory';
import { DISHES, type Order, takeNext } from '../../mcdonalds-order';

describe('inventory takeaway', () => {
  it('takes exactly the first served portion and can consume it through the common use path', () => {
    const order: Order = { step: 'served', tray: ['burger', 'fries'], eating: undefined };
    const result = takeNext(order);
    expect(result).toEqual({ dish: 'burger', order: { step: 'served', tray: ['fries'], eating: undefined } });
    expect(order.tray).toEqual(['burger', 'fries']);
    const accepted = takeItem(emptyInventory(), { item: 'burger' });
    expect(accepted.outcome).toBe('taken');
    expect(advanceItemUse(startItemUse(accepted.inventory), 1500).slots).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('takes the last portion once and leaves no order to take twice', () => {
    const result = takeNext({ step: 'served', tray: ['applePie'], eating: undefined });
    expect(result).toEqual({ dish: 'applePie', order: { step: 'none' } });
    expect(takeNext(result.order)).toEqual({ order: { step: 'none' } });
  });

  it('fits four of six portions and leaves the two refused portions on the tray', () => {
    let order: Order = { step: 'served', tray: DISHES, eating: undefined };
    let inventory: Inventory = emptyInventory();
    for (let tap = 0; tap < 6; tap += 1) {
      const candidate = takeNext(order);
      expect(candidate.dish).toBeDefined();
      if (candidate.dish === undefined) return;
      const accepted = takeItem(inventory, { item: candidate.dish });
      expect(accepted.outcome).toBe(tap < 4 ? 'taken' : 'full');
      if (accepted.outcome === 'taken') { inventory = accepted.inventory; order = candidate.order; }
    }
    expect(inventory.slots.map((entry) => entry?.item)).toEqual(['burger', 'fries', 'nuggets', 'cola']);
    expect(order).toEqual({ step: 'served', tray: ['iceCream', 'applePie'], eating: undefined });
  });
});

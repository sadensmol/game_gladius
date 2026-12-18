import { describe, expect, it } from 'vitest';
import { closeMenu, type Dish, eatNext, NO_ORDER, openMenu, type Order, passTime, placeOrder, toggleDish } from './mcdonalds-order';

describe('mcdonalds-order', () => {
const COOKING_MS = 10_000;
const EATING_MS = 1_500;

const NOTHING_CHOSEN: Order = { step: 'choosing', dishes: [] };

function choose(...dishes: readonly Dish[]): Order {
  return dishes.reduce(toggleDish, openMenu(NO_ORDER));
}

function serve(...dishes: readonly Dish[]): Order {
  return passTime(placeOrder(choose(...dishes)), COOKING_MS);
}

describe('the menu', () => {
  it('holds each chosen dish, and a second tap takes it back (TECH-132 AC4)', () => {
    expect(openMenu(NO_ORDER)).toEqual(NOTHING_CHOSEN);
    expect(choose('burger', 'cola')).toEqual({ step: 'choosing', dishes: ['burger', 'cola'] });
    expect(choose('burger', 'cola', 'burger')).toEqual({ step: 'choosing', dishes: ['cola'] });
    expect(choose('burger', 'burger')).toEqual(NOTHING_CHOSEN);
  });

  it('takes no order without a dish, and no order when it closes (TECH-132 AC4)', () => {
    expect(placeOrder(choose())).toEqual(NOTHING_CHOSEN);
    expect(placeOrder(choose('burger', 'burger'))).toEqual(NOTHING_CHOSEN);
    expect(closeMenu({ step: 'choosing', dishes: ['cola'] })).toEqual(NO_ORDER);
  });
});

describe('the food', () => {
  it('cooks for ten seconds (TECH-132 AC5)', () => {
    const ordered = placeOrder(choose('fries', 'cola'));
    expect(ordered).toEqual({ step: 'cooking', dishes: ['fries', 'cola'], leftMs: COOKING_MS });
    expect(passTime(ordered, 4_000)).toEqual({ step: 'cooking', dishes: ['fries', 'cola'], leftMs: 6_000 });
    expect(passTime(passTime(ordered, COOKING_MS - 1), 1)).toEqual({ step: 'served', tray: ['fries', 'cola'] });
    expect(passTime(ordered, 10 * COOKING_MS), 'after one very long frame').toEqual({ step: 'served', tray: ['fries', 'cola'] });
  });

  it('cannot change or be ordered again while it cooks (TECH-132 AC5)', () => {
    const cooking: Order = { step: 'cooking', dishes: ['cola'], leftMs: COOKING_MS };
    const ordered = placeOrder(choose('cola'));
    expect(openMenu(ordered)).toEqual(cooking);
    expect(closeMenu(ordered)).toEqual(cooking);
    expect(toggleDish(ordered, 'burger')).toEqual(cooking);
    expect(placeOrder(ordered)).toEqual(cooking);
    expect(eatNext(ordered)).toEqual(cooking);
  });

  it('is eaten dish by dish, each in one and a half seconds (TECH-132 AC6)', () => {
    const eating = eatNext(serve('fries', 'cola'));
    expect(eating).toMatchObject({ step: 'served', tray: ['cola'], eating: { dish: 'fries' } });
    expect(passTime(eating, EATING_MS - 1)).toMatchObject({ tray: ['cola'], eating: { dish: 'fries' } });
    expect(passTime(passTime(eating, EATING_MS - 1), 1)).toEqual({ step: 'served', tray: ['cola'] });
  });

  it('stays on the tray while another dish is eaten (TECH-132 AC6)', () => {
    const eating = eatNext(serve('fries', 'cola'));
    expect(eating).toMatchObject({ step: 'served', tray: ['cola'], eating: { dish: 'fries' } });
    expect(eatNext(eating)).toEqual(eating);
  });
});

describe('a new order', () => {
  it('is possible after the last dish (TECH-132 AC7)', () => {
    const first = passTime(eatNext(serve('fries', 'cola')), EATING_MS);
    const last = passTime(eatNext(first), EATING_MS);
    expect(last).toEqual(NO_ORDER);
    expect(openMenu(last)).toEqual(NOTHING_CHOSEN);
  });

  it('is not possible while the last dish is eaten or lies on the tray (TECH-132 AC7)', () => {
    const served = serve('cola');
    expect(openMenu(served)).toEqual({ step: 'served', tray: ['cola'] });
    const eating = passTime(eatNext(served), EATING_MS - 1);
    expect(openMenu(eating)).toMatchObject({ step: 'served', tray: [], eating: { dish: 'cola' } });
  });
});
});

import { describe, expect, it, vi } from 'vitest';

import { APPLE, COOKED_PASTA, COOKIES, JAM, MILK, PIE, PLATE } from '../../assets';
import { GameClock } from '../../game-clock';
import { isFood } from '../../scenes/eating';
import type { ItemPart } from '../../scenes/storage';
import type { RoomName } from '../../scenes/training';
import { FakeGame } from '../club-entrance/fake-game';
import { expectPicture, goThrough, jump, MINUTE_MS, pass, tapHand, use } from '../metro-stops/moves';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const COOKING_MS = 3 * MINUTE_MS;
const EATING_MS = 2_500;
const FOOD = { apple: APPLE, milk: MILK, cookies: COOKIES, jam: JAM, pie: PIE, cookedPasta: COOKED_PASTA } as const;
const NO_FOOD: readonly ItemPart[] = ['plate', 'mug', 'pasta', 'soap', 'shampoo', 'towel'];
const FOOD_PLACES: readonly { readonly room: RoomName; readonly from: RoomName }[] = [
  { room: 'kitchen', from: 'hall' },
  { room: 'toilet', from: 'bedroom' },
  { room: 'street', from: 'ground' },
  { room: 'firstTrain', from: 'varketili' },
  { room: 'universityStreet', from: 'technicalUniversity' },
];

function inKitchen(carried?: ItemPart): { readonly game: FakeGame; readonly clock: GameClock } {
  const clock = new GameClock();
  return { game: new FakeGame({ room: 'kitchen', from: 'hall', ...(carried === undefined ? {} : { carried }) }, { clock }), clock };
}

describe('the stove', () => {
  it('bakes a pie in three minutes, which count down, and the character takes it (TECH-129 flat AC13)', () => {
    const { game, clock } = inKitchen();
    use(game, 'stove');
    const counts: string[] = [];
    for (let passed = 0; passed < COOKING_MS - MINUTE_MS / 2; passed += MINUTE_MS) {
      pass(game, clock, MINUTE_MS / 2);
      counts.push(game.texts().filter((text) => /^\d$/.test(text)).join());
      expectPicture(game, PIE, 0);
      pass(game, clock, MINUTE_MS / 2);
    }
    expect(counts, 'the minutes left').toEqual(['3', '2', '1']);

    pass(game, clock, MINUTE_MS / 2);
    expect(game.texts().filter((text) => /^\d$/.test(text)), 'the count at the end').toEqual([]);
    expectPicture(game, PIE);
    use(game, 'pie');
    goThrough(game, 'left', 'hall');
    expectPicture(game, PIE);
  });

  it('cooks the raw pasta that the character holds (TECH-129 flat AC13)', () => {
    const { game, clock } = inKitchen('pasta');
    use(game, 'stove');
    jump(game, clock, COOKING_MS + MINUTE_MS / 2);
    expectPicture(game, COOKED_PASTA);
    expectPicture(game, PIE, 0);
  });

  it('goes on cooking one dish while the character taps again and is in another room (TECH-129 flat AC13)', () => {
    const { game, clock } = inKitchen('plate');
    use(game, 'stove');
    jump(game, clock, MINUTE_MS);
    tapHand(game, 'stove');
    goThrough(game, 'left', 'hall');
    jump(game, clock, 1.9 * MINUTE_MS);
    goThrough(game, 'right', 'kitchen');
    expectPicture(game, PIE, 0);
    goThrough(game, 'left', 'hall');
    jump(game, clock, 0.2 * MINUTE_MS);
    goThrough(game, 'right', 'kitchen');
    expectPicture(game, PIE);
    expectPicture(game, PLATE);
  });
});

describe('the button of the food in the hand', () => {
  it('shows with each food, and a tap eats it (TECH-129 flat AC14)', () => {
    for (const [carried, picture] of Object.entries(FOOD) as [ItemPart, (typeof FOOD)[keyof typeof FOOD]][]) {
      const game = new FakeGame({ room: 'bedroom', carried });
      expect(game.pushUpButton(), `${carried}: the button`).toBeDefined();
      game.tapPushUp();
      game.run(EATING_MS);
      expectPicture(game, picture, 0);
      expect(game.pushUpButton(), `${carried}: the button after the meal`).toBeUndefined();
    }
  });

  it('shows in other rooms and places (TECH-129 flat AC14)', () => {
    for (const place of FOOD_PLACES) {
      const game = new FakeGame({ ...place, carried: 'apple', kimonoOn: true }, { clock: new GameClock() });
      expect(game.pushUpButton(), `${place.room}: the button`).toBeDefined();
      game.tapPushUp();
      game.run(EATING_MS);
      expectPicture(game, APPLE, 0);
    }
  });

  it('is only for food (TECH-129 flat AC14)', () => {
    for (const food of Object.keys(FOOD) as ItemPart[]) {
      expect(isFood(food), food).toBe(true);
    }
    for (const item of NO_FOOD) {
      expect(isFood(item), item).toBe(false);
      expect(new FakeGame({ room: 'bedroom', carried: item }).pushUpButton(), `${item}: a button`).toBeUndefined();
    }
  });

  it('is away while the menu of the McDonald\'s is open (TECH-129 flat AC14)', () => {
    const game = new FakeGame({ room: 'mcdonalds', from: 'clubStreet', carried: 'apple' });
    expect(game.pushUpButton(), 'the button at the door').toBeDefined();
    use(game, 'counter');
    expect(game.pushUpButton(), 'the button with the open menu').toBeUndefined();
  });
});

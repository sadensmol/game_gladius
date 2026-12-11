import { describe, expect, it, vi } from 'vitest';

import { APPLE, DISH_BURGER, DISH_FRIES } from '../../assets';
import { menuLayout } from '../../scenes/mcdonalds-menu';
import { FakeGame } from '../club-entrance/fake-game';
import { expectPicture, goThrough, tapHand, use } from '../metro-stops/moves';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

describe('carried food during a restaurant visit', () => {
  it('keeps the apple through ordering and every tray dish, then restores its food action (TECH-129 B6)', () => {
    const game = new FakeGame({ room: 'mcdonalds', from: 'clubStreet', carried: 'apple' });
    expectPicture(game, APPLE);
    expect(game.pushUpButton(), 'food action before ordering').toBeDefined();

    use(game, 'counter');
    expect(game.pushUpButton(), 'no carried-food action in the menu').toBeUndefined();
    const menu = menuLayout(game.window.width, game.window.height);
    for (const box of [menu.dishes.burger, menu.dishes.fries, menu.order]) {
      game.tap({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
      game.run(20);
    }
    expect(game.pushUpButton(), 'food action while the order cooks').toBeDefined();
    expectPicture(game, DISH_BURGER, 0);
    expectPicture(game, DISH_FRIES, 0);
    game.run(5_000);
    expect(game.pushUpButton(), 'food action during cooking').toBeDefined();
    game.run(5_000);
    expectPicture(game, DISH_BURGER);
    expectPicture(game, DISH_FRIES);
    expectPicture(game, APPLE);
    expect(game.pushUpButton(), 'no carried-food action with a full tray').toBeUndefined();

    use(game, 'table');
    game.run(700);
    expectPicture(game, DISH_BURGER);
    expectPicture(game, DISH_FRIES);
    expect(game.pushUpButton(), 'no carried-food action during the first dish').toBeUndefined();
    game.run(800);
    expectPicture(game, DISH_BURGER, 0);
    expectPicture(game, DISH_FRIES);
    expectPicture(game, APPLE);
    expect(game.pushUpButton(), 'no carried-food action while a tray dish remains').toBeUndefined();

    tapHand(game, 'table');
    game.run(700);
    expectPicture(game, DISH_FRIES);
    expectPicture(game, APPLE);
    expect(game.pushUpButton(), 'no carried-food action while the last dish is being eaten').toBeUndefined();
    game.run(800);
    expectPicture(game, DISH_FRIES, 0);
    expectPicture(game, APPLE);
    expect(game.pushUpButton(), 'food action returns only after the meal').toBeDefined();

    goThrough(game, 'left', 'clubStreet');
    expectPicture(game, APPLE);
    game.tapPushUp();
    game.run(2_000);
    expectPicture(game, APPLE, 0);
    expect(game.pushUpButton(), 'the apple was still carried and can now be eaten').toBeUndefined();
  });
});

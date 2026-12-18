import { afterEach, describe, expect, it, vi } from 'vitest';

import { MCDONALDS_COUNTER, MCDONALDS_TABLE } from '../assets';
import { GameClock } from '../game-clock';
import { expectPicture, FakeGame, goThrough, use, walkTo } from '../test-support/fake-game';
import { menuLayout } from './mcdonalds-menu';

vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class { constructor(_config?: unknown) {} },
}));

describe("McDonald's scene", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('orders dishes at the counter, waits for cooking, and eats at the table before leaving', () => {
    const clock = new GameClock();
    const game = new FakeGame({ room: 'mcdonalds', from: 'clubStreet', kimonoOn: true }, { clock, player: { age: 30 } });
    expectPicture(game, MCDONALDS_COUNTER);
    expectPicture(game, MCDONALDS_TABLE);

    use(game, 'counter');
    const layout = menuLayout(game.window.width, game.window.height);
    const burger = layout.dishes.burger;
    game.tap({ x: burger.x + burger.width / 2, y: burger.y + burger.height / 2 });
    game.run(40);
    game.tap({ x: layout.order.x + layout.order.width / 2, y: layout.order.y + layout.order.height / 2 });
    game.run(40);

    for (let i = 0; i < 40; i += 1) {
      clock.run(500);
      game.run(500, 100);
    }

    walkTo(game, 'table');
    use(game, 'table');
    for (let i = 0; i < 40; i += 1) {
      clock.run(500);
      game.run(500, 100);
    }

    goThrough(game, 'left', 'clubStreet');
    expect(game.room).toBe('clubStreet');
  });
});

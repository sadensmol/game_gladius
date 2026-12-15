import { afterEach, describe, expect, it, vi } from 'vitest';

import { pushUpButtonPlace } from '../../scenes/club';
import { actionBounds, cafeGame, standAtSchoolObject } from './interaction-game';

vi.mock('phaser', () => ({ Scene: class {}, Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) } }));

const games: ReturnType<typeof cafeGame>[] = [];
afterEach(() => { for (const game of games.splice(0)) game.stop(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('cafe food and seat target clearance', () => {
  it.each([false, true])('keeps the actual food circle clear of the chair at 1024x768 seated=%s', seated => {
    const game = cafeGame(); games.push(game);
    standAtSchoolObject(game, 'counter');
    game.text('Take a snack'); game.text('Apple');
    game.until(() => game.words().includes('Eat'));
    game.resize({ width: 1024, height: 768 }); game.run(20);
    standAtSchoolObject(game, 'seat', 2);
    if (seated) game.text('Sit');
    const seat = actionBounds(game, seated ? 'Get up' : 'Sit');
    const place = pushUpButtonPlace(1024, 768);
    const food = game.shown().find(n => n.kind === 'circle' && n.interactive && n.x === place.x && n.y === place.y);
    expect(food, 'the actual alternate food control must be visible').toBeDefined();
    if (!food) return;
    const x = Math.max(seat.left, Math.min(food.x, seat.left + seat.width));
    const y = Math.max(seat.top, Math.min(food.y, seat.top + seat.height));
    expect.soft(Math.hypot(x - food.x, y - food.y) - food.displayWidth / 2,
      'the chair target must leave eight pixels before the actual food circle, not just its bounding-box corner').toBeGreaterThanOrEqual(8);
    const point = { x: food.x - food.displayWidth / 2 * 0.28, y: food.y - food.displayHeight / 2 * 0.83 };
    game.tap(point); game.run(20);
    expect(game.checkpoint(), 'a tap inside the visible food circle must start food use, not toggle the chair').toMatchObject({ using: { slot: 0 } });
  });
});

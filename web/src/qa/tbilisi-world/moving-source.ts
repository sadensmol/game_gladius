import { expect } from 'vitest';

import { boxOf, type FakeGame, type Point, type Shown } from '../club-entrance/fake-game';

export function approachDrawnSource(game: FakeGame, source: Shown): Point {
  for (let step = 0; step < 100; step += 1) {
    const box = boxOf(source);
    const target = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
    if (Math.abs(game.bodyMiddle().x - target.x) <= 20) return target;
    game.holdButton(game.bodyMiddle().x < target.x ? 'right' : 'left', 60, 20);
  }
  return expect.fail(`${game.room}: the moving drawn source must become reachable`);
}

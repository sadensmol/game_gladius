import { describe, expect, it, vi } from 'vitest';

import { FakeGame, IPAD_LANDSCAPE } from '../club-entrance/fake-game';
import { goThrough } from '../metro-stops/moves';
import { ROSTERS, expectBounded, expectRoster } from './observations';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

describe('street dog movement', () => {
  it('runs every dog without input and reverses travel inside the street', () => {
    for (const { station, ids } of ROSTERS) {
      const game = new FakeGame({ room: `${station}Street`, from: station });
      const start = expectRoster(game, ids).map(({ x }) => x);
      const positions = ids.map(() => new Set<number>());
      const directions = ids.map(() => new Set<number>());
      let previous = start;
      for (let frame = 0; frame < 600; frame += 1) {
        game.run(100, 100);
        const current = expectRoster(game, ids).map(({ x }) => x);
        expectBounded(game);
        current.forEach((x, index) => {
          positions[index]?.add(x);
          const delta = x - (previous[index] ?? x);
          if (Math.abs(delta) > 0.01) directions[index]?.add(Math.sign(delta));
        });
        previous = current;
      }
      for (const [index, id] of ids.entries()) {
        expect(positions[index]?.size, `${id}: autonomous travel`).toBeGreaterThan(10);
        expect([...(directions[index] ?? [])].sort(), `${id}: turns instead of escaping`).toEqual([-1, 1]);
      }
      expect(game.opened).toEqual([]);
    }
  });

  it('keeps bounded motion with a long frame on a narrow street', () => {
    const game = new FakeGame({ room: 'samgoriSight', from: 'samgoriStreet' }, { size: { width: 320, height: 600 } });
    expectRoster(game, ['bukhanka', 'chernops']);
    game.run(60_000, 60_000);
    expectRoster(game, ['bukhanka', 'chernops']);
    expectBounded(game);
    const before = expectRoster(game, ['bukhanka', 'chernops']).map(({ x }) => x);
    game.run(200, 20);
    expectBounded(game);
    expect(expectRoster(game, ['bukhanka', 'chernops']).map(({ x }) => x)).not.toEqual(before);
  });

  it('keeps walking jumping and doors usable during a street round trip', () => {
    const game = new FakeGame({ room: 'samgoriStreet', from: 'samgori' });
    expectRoster(game, ['bukhanka', 'chernops']);
    const start = game.bodyMiddle();
    game.holdButton('right', 400);
    expect(game.bodyMiddle().x).toBeGreaterThan(start.x);
    game.run(20);
    const standing = game.bodyMiddle();
    game.holdButton('up', 160);
    expect(game.bodyMiddle().y).toBeLessThan(standing.y);
    game.run(2000);
    expect(game.bodyMiddle().y).toBeCloseTo(standing.y, 3);
    game.holdButton('left', 200);
    expect(game.bodyMiddle().x).toBeLessThan(standing.x);
    goThrough(game, 'right', 'samgoriSight');
    expectRoster(game, ['bukhanka', 'chernops']);
    goThrough(game, 'left', 'samgoriStreet');
    expectRoster(game, ['bukhanka', 'chernops']);
    goThrough(game, 'left', 'samgori');
    expectRoster(game, []);
    goThrough(game, 'left', 'samgoriStreet');
    expectRoster(game, ['bukhanka', 'chernops']);
  });

  it('keeps counts and refuses far-door taps through repeated visits', () => {
    const game = new FakeGame({ room: 'libertySquareStreet', from: 'libertySquare' }, { size: IPAD_LANDSCAPE });
    expectRoster(game, ['tatushka']);
    for (let visit = 0; visit < 3; visit += 1) {
      game.retreat('left');
      game.tapDoor('left');
      game.run(1000);
      expect(game.room, 'a far door still refuses a tap').toBe('libertySquareStreet');
      goThrough(game, 'left', 'libertySquare');
      expectRoster(game, []);
      goThrough(game, 'left', 'libertySquareStreet');
      expectRoster(game, ['tatushka']);
      game.run(200);
      expectRoster(game, ['tatushka']);
    }
    expect(game.opened).toHaveLength(6);
  });
});

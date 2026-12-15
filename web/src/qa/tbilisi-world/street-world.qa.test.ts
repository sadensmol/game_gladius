import { afterEach, describe, expect, it, vi } from 'vitest';

import type { RoomName } from '../../scenes/training';
import { roomScale } from '../../scenes/room-geometry';
import { FakeGame } from '../club-entrance/fake-game';
import { portal } from './observations';

vi.mock('phaser', () => ({ Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } }, Scene: class {} }));
afterEach(() => vi.restoreAllMocks());

const CITY = ['varketili', 'samgori', 'isani', 'aragveli300', 'avlabari', 'libertySquare', 'rustaveli', 'marjanishvili', 'stationSquare', 'tsereteli'] as const;
const STREETS: readonly RoomName[] = ['street', ...CITY.flatMap((station) => [`${station}Street`, `${station}Sight`] as const), 'universityStreet', 'clubStreet'];

describe('the fixed street world', () => {
  it('reveals both sides of every exterior and stops at finite body-safe ends', () => {
    for (const room of STREETS) {
      const game = new FakeGame({ room, kimonoOn: true }, { size: { width: 800, height: 600 } });
      const anchor = portal(game, room.endsWith('Sight') ? 'leftDoor' : 'door');
      const start = anchor.x;
      game.holdButton('right', 12_000, 100);
      expect(anchor.x, `${room}: scenery follows real travel beyond the opening view`).toBeLessThan(start - 400);
      const right = { anchor: anchor.x, body: game.bodyMiddle().x };
      game.holdButton('right', 1_000, 100);
      expect({ anchor: anchor.x, body: game.bodyMiddle().x }, `${room}: finite right boundary`).toEqual(right);
      expect(game.bodyMiddle().x + 0.3 * game.body().displayWidth).toBeLessThanOrEqual(800.5);
      game.holdButton('left', 12_000, 100);
      expect(anchor.x - right.anchor, `${room}: the left neighborhood is not another room`).toBeGreaterThan(800);
      const left = { anchor: anchor.x, body: game.bodyMiddle().x };
      game.holdButton('left', 1_000, 100);
      expect({ anchor: anchor.x, body: game.bodyMiddle().x }, `${room}: finite left boundary`).toEqual(left);
      expect(game.bodyMiddle().x - 0.3 * game.body().displayWidth).toBeGreaterThanOrEqual(-0.5);
      expect(game.room).toBe(room);
    }
  });

  it('preserves the same world span through extreme views ages long frames and zero-size suspension', () => {
    for (const age of [3, 30, 50]) {
      const game = new FakeGame({ room: 'samgoriStreet', kimonoOn: true }, { size: { width: 800, height: 600 }, player: { age } });
      game.holdButton('left', 120_000, 120_000);
      const left = game.bodyMiddle().x - portal(game, 'door').x;
      game.holdButton('right', 120_000, 120_000);
      const span = game.bodyMiddle().x - portal(game, 'door').x - left;
      expect(span, `age ${age}: travel is wider than the old window`).toBeGreaterThan(2_000);
      for (const size of [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 1180, height: 820 }, { width: 820, height: 1180 }, { width: 3840, height: 480 }]) {
        game.resize(size);
        const scale = roomScale(size.width, size.height);
        const before = (game.bodyMiddle().x - portal(game, 'door').x) / scale;
        expect(Number.isFinite(before)).toBe(true);
        expect(before, 'rotation preserves the world end, not a viewport fraction').toBeCloseTo(left + span, 2);
        game.resize({ width: 0, height: 0 });
        game.run(100, 100);
        game.resize(size);
        expect((game.bodyMiddle().x - portal(game, 'door').x) / scale).toBeCloseTo(before, 2);
      }
    }
  });
});

import { describe, expect, it, vi } from 'vitest';

import { CLUB_DOOR, CLUB_DOOR_OPEN, EMBLEM, GIRL } from '../../assets';
import type { GameClock } from '../../game-clock';
import { clockStripHeight } from '../../scenes/clock-place';
import { buttonLayout } from '../../scenes/training';
import { clockAt } from '../club-entrance/clock-at';
import { type Box, boxOf, EVERY_WINDOW, FakeGame, TOLERANCE, type WindowSize } from '../club-entrance/fake-game';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const DOOR_TIME_MS = 1_000;

function onClubStreet(clock: GameClock, size?: WindowSize): FakeGame {
  return new FakeGame({ room: 'clubStreet', from: 'universityStreet', kimonoOn: true }, { clock, size });
}

// round, over the top half of the club door, clear of the clock and the settings button
function expectEmblemOverDoor(game: FakeGame, label: string): Box {
  game.approach('left');
  game.run(20);
  const emblems = game.pictures(EMBLEM).map(boxOf);
  expect(emblems, `${label}: emblems`).toHaveLength(1);
  const [emblem] = emblems as [Box];
  const { width, height } = game.window;
  const door = game.doorAt('left');
  const radius = emblem.width / 2;
  const middle = { x: emblem.left + radius, y: emblem.top + emblem.height / 2 };
  expect(emblem.height, `${label}: as high as wide`).toBeCloseTo(emblem.width, 1);
  expect(emblem.width, `${label}: wide enough to see`).toBeGreaterThanOrEqual(0.4 * door.width);
  expect(Math.abs(middle.x - (door.left + door.width / 2)), `${label}: from the middle of the door`).toBeLessThanOrEqual(door.width / 4);
  expect(middle.y, `${label}: in the top half of the door`).toBeLessThanOrEqual(door.top + door.height / 2);
  expect(emblem.left >= -TOLERANCE && emblem.left + emblem.width <= width + TOLERANCE && emblem.top + emblem.height <= height, `${label}: whole`).toBe(true);
  expect(emblem.top, `${label}: under the clock`).toBeGreaterThanOrEqual(clockStripHeight(width, height) - TOLERANCE);
  const { settings } = buttonLayout(width, height);
  expect(Math.hypot(middle.x - settings.x, middle.y - settings.y), `${label}: clear of the settings button`).toBeGreaterThanOrEqual(
    radius + settings.radius - TOLERANCE,
  );
  return emblem;
}

describe('the emblem outside the club', () => {
  it('hangs over the open door, the closed door and the barred door, behind the character (TECH-136 AC1)', () => {
    for (const { clock, door, label } of [
      { clock: clockAt('tuesday', 8), door: CLUB_DOOR_OPEN, label: 'open' },
      { clock: clockAt('tuesday', 11), door: CLUB_DOOR, label: 'closed' },
      { clock: clockAt('wednesday', 11), door: CLUB_DOOR, label: 'barred' },
    ]) {
      const game = onClubStreet(clock);
      expectEmblemOverDoor(game, label);
      const shown = game.shown();
      const orderOf = (picture: typeof door): number => shown.findIndex((other) => game.pictures(picture).includes(other));
      expect(orderOf(EMBLEM), `${label}: in front of the door`).toBeGreaterThan(orderOf(door));
      expect(orderOf(EMBLEM), `${label}: behind the character`).toBeLessThan(orderOf(GIRL));
    }
  });

  it('is whole and under the clock in every window, also after a change of the window (TECH-136 AC1)', () => {
    const resized = onClubStreet(clockAt('tuesday', 8), { width: 0, height: 0 });
    for (const size of [{ width: 800, height: 600 }, ...EVERY_WINDOW]) {
      resized.resize(size);
      for (const game of [onClubStreet(clockAt('tuesday', 8), size), resized]) {
        expectEmblemOverDoor(game, `${size.width}x${size.height}`);
      }
    }
  });

  it('lets a tap through to the door (TECH-136 AC1)', () => {
    const game = onClubStreet(clockAt('tuesday', 8));
    game.approach('left');
    const { left, top, width, height } = expectEmblemOverDoor(game, 'at the door');
    game.tap({ x: left + width / 2, y: top + height / 2 });
    game.run(DOOR_TIME_MS);
    expect(game.room, 'behind the door').toBe('club');
  });
});

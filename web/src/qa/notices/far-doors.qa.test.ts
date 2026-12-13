import { beforeEach, describe, expect, it, vi } from 'vitest';

import { clockAt } from '../club-entrance/clock-at';
import { type End, FakeGame } from '../club-entrance/fake-game';
import { clearLog, shownNotices } from './notice-log';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

// longer than a door takes to open, also after a knock
const DOOR_TIME_MS = 3_000;

function tapFarDoor(game: FakeGame, end: End): void {
  if (game.room === 'club') game.holdButton('left', 200);
  else game.walk(end === 'left' ? 'right' : 'left');
  expect(game.isHandShown(end), 'the hand on the far door').toBe(false);
  const { left, top, width, height } = game.doorAt(end);
  expect(left + width / 2, 'the far door target remains on screen').toBeGreaterThan(0);
  expect(left + width / 2, 'the far door target remains on screen').toBeLessThan(game.window.width);
  game.tap({ x: left + width / 2, y: top + 0.95 * height });
  game.run(DOOR_TIME_MS);
}

beforeEach(clearLog);

describe('a tap from afar on a door that the character cannot enter', () => {
  it('names the kimono in the kitchen (TECH-134 AC4)', () => {
    const game = new FakeGame({ room: 'kitchen', from: 'hall' });
    tapFarDoor(game, 'right');
    expect(shownNotices()).toEqual(['putOnKimono']);
    expect(game.opened, 'rooms opened').toEqual([]);
  });

  it('says on the street of the club that there is no training (TECH-134 AC5)', () => {
    const game = new FakeGame({ room: 'clubStreet', from: 'universityStreet', kimonoOn: true }, { clock: clockAt('wednesday', 9) });
    tapFarDoor(game, 'left');
    expect(shownNotices()).toEqual(['noTraining']);
    expect(game.opened, 'rooms opened').toEqual([]);
  });

  it('names the push-ups in the club (TECH-134 AC6)', () => {
    const game = new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true, late: true }, { clock: clockAt('tuesday', 11) });
    tapFarDoor(game, 'right');
    expect(shownNotices()).toEqual(['doPushUps']);
    expect(game.opened, 'rooms opened').toEqual([]);
  });
});

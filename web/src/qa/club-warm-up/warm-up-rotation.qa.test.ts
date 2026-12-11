import { describe, expect, it, vi } from 'vitest';

import { IPAD_LANDSCAPE, IPAD_PORTRAIT } from '../club-entrance/fake-game';
import { comeIn, isTrainingStarted, people } from './warm-up-game';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const FRAME_MS = 20;
const LIMIT_MS = 40_000;

describe('warm-up rotation (TECH-136 B1)', () => {
  it('preserves roll progress when the window rotates without elapsed time', () => {
    const game = comeIn({ size: IPAD_PORTRAIT });
    let elapsedMs = 0;
    while (
      elapsedMs < LIMIT_MS &&
      !(people(game).length === 5 && people(game).some(({ angle }) => angle > 90 && angle < 180))
    ) {
      game.run(FRAME_MS);
      elapsedMs += FRAME_MS;
    }
    const participants = people(game);
    const before = participants.map(({ angle }) => angle);
    expect(participants).toHaveLength(5);
    expect(before.some((angle) => angle > 90 && angle < 180), 'a forward roll before rotation').toBe(true);
    expect(isTrainingStarted(game)).toBe(false);

    game.resize(IPAD_LANDSCAPE);

    expect(participants.map(({ angle }) => angle), `roll progress after rotation at ${elapsedMs} ms, with no time advance`).toEqual(before);
  });

  it('keeps everybody standing when the window rotates immediately after completion', () => {
    const game = comeIn({ size: IPAD_PORTRAIT });
    let elapsedMs = 0;
    while (
      elapsedMs < LIMIT_MS &&
      !(isTrainingStarted(game) && people(game).length === 5 && people(game).every(({ angle }) => angle === 0))
    ) {
      game.run(FRAME_MS);
      elapsedMs += FRAME_MS;
    }
    expect(isTrainingStarted(game), 'the completed warm-up').toBe(true);
    expect(people(game).map(({ angle }) => angle), 'everybody standing before rotation').toEqual([0, 0, 0, 0, 0]);

    game.resize(IPAD_LANDSCAPE);

    expect.soft(people(game).map(({ angle }) => angle), `everybody standing immediately after rotation at ${elapsedMs} ms`).toEqual([0, 0, 0, 0, 0]);
    game.run(3_000);
    expect(people(game).map(({ angle }) => angle), 'everybody still standing 3000 ms after rotation').toEqual([0, 0, 0, 0, 0]);
  });
});

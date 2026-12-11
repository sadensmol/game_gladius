import { beforeEach, describe, expect, it, vi } from 'vitest';

import { clearLog, noticeNow, shownNotices } from '../notices/notice-log';
import { comeIn, isTrainingStarted, runWarmUp } from './warm-up-game';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const PRESS_MS = 40;
const DOOR_MS = 1_000;

beforeEach(clearLog);

describe('warm-up refusal notices', () => {
  it('explains blocked arrows, jump and exit without interrupting the automatic warm-up', () => {
    const game = comeIn();
    const quiet = comeIn();
    const player = game.body();
    const quietPlayer = quiet.body();

    for (const name of ['left', 'right', 'up'] as const) {
      clearLog();
      game.holdButton(name, PRESS_MS);
      quiet.run(PRESS_MS);
      expect(shownNotices(), name).toEqual(['finishWarmUp']);
      expect([player.x, player.y, player.angle], `${name}: only the automatic movement`).toEqual([quietPlayer.x, quietPlayer.y, quietPlayer.angle]);
    }

    clearLog();
    game.tapDoor('right');
    game.run(DOOR_MS);
    quiet.run(DOOR_MS);

    expect([...new Set(shownNotices())], 'the door picture and any visible hand').toEqual(['finishWarmUp']);
    expect(game.room).toBe('club');
    expect(game.opened).toEqual([]);
    expect([player.x, player.y, player.angle], 'the refused exit preserves the warm-up').toEqual([quietPlayer.x, quietPlayer.y, quietPlayer.angle]);
    expect(isTrainingStarted(game)).toBe(false);
  });

  it('restores arrows, jump and exit without a refusal notice after completion', () => {
    const game = comeIn();
    const player = game.body();
    runWarmUp(game);
    expect(isTrainingStarted(game)).toBe(true);
    clearLog();

    const before = player.x;
    game.holdButton('right', 400);
    const right = player.x;
    expect(right).toBeGreaterThan(before + 20);
    game.holdButton('left', 400);
    expect(player.x).toBeLessThan(right - 20);
    const floor = player.y;
    game.holdButton('up', 200);
    expect(player.y).toBeLessThan(floor - 20);

    game.run(DOOR_MS);
    game.walk('right');
    game.tapHand('right');
    game.run(DOOR_MS);

    expect(game.opened).toEqual(['clubStreet']);
    expect(shownNotices()).toEqual([]);
    expect(noticeNow(), 'no notice survives the room change').toBeUndefined();
  });
});

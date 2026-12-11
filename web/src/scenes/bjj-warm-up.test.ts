import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { TRAINER_START } from '../assets';
import { boxOf, type FakeGame } from '../qa/club-entrance/fake-game';
import { comeIn, isTrainingStarted, people, runWarmUp } from '../qa/club-warm-up/warm-up-game';
import { clearLog, noticeNow } from '../qa/notices/notice-log';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

function tapCommand(game: FakeGame, words: string): void {
  const command = game.shown().find((shown) => shown.kind === 'text' && shown.text === words);
  expect(command, words).toBeDefined();
  if (command === undefined) return;
  const { left, top, width, height } = boxOf(command);
  game.tap({ x: left + width / 2, y: top + height / 2 });
}

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null, setItem: () => undefined });
  clearLog();
});

afterEach(() => vi.unstubAllGlobals());

describe('BJJ practice after the integrated warm-up', () => {
  it('waits for the full warm-up and final trainer phrase before offering practice', () => {
    const game = comeIn({ player: { age: 30 } });
    let elapsedMs = 0;
    for (; elapsedMs < 120_000 && !isTrainingStarted(game); elapsedMs += 100) {
      expect(game.texts()).not.toContain('Practice');
      game.run(100);
    }
    expect(isTrainingStarted(game)).toBe(true);
    expect(elapsedMs).toBeGreaterThan(15_000);
    expect(game.texts()).not.toContain('Practice');
    game.run(1_600);
    expect(game.texts()).not.toContain('Practice');
    game.run(400);
    expect(game.texts()).toContain('Practice');
    expect(people(game)).toHaveLength(5);
    console.info(`Integrated warm-up reached the final phrase at ${elapsedMs} simulated milliseconds.`);
  });

  it('keeps classmates and completed preparation across practice replay and exit refusal', () => {
    const game = comeIn({ player: { age: 30 } });
    runWarmUp(game);
    game.run(2_000);
    tapCommand(game, 'Practice');
    game.run(5_400);
    tapCommand(game, 'Frame');
    game.run(1_600);
    expect(game.texts().some((words) => words.includes('1 / 3'))).toBe(true);
    game.tapDoor('right');
    expect(noticeNow()).toBe('closePractice');
    expect(game.opened).toEqual([]);
    tapCommand(game, 'Watch again');
    game.run(5_400);
    expect(game.texts().some((words) => words.includes('0 / 3'))).toBe(true);
    expect(people(game)).toHaveLength(5);
    expect(game.sounds.filter((key) => key === TRAINER_START.en.key)).toHaveLength(1);
    tapCommand(game, 'Close');
    expect(game.texts()).toContain('Practice');
    expect(people(game)).toHaveLength(5);
  });
});

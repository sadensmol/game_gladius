import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GameClock } from '../../game-clock';
import { TrainingScene } from '../../scenes/training';
import { FakeGame } from '../club-entrance/fake-game';
import { tapHand, walkTo } from '../metro-stops/moves';

const runtime = vi.hoisted(() => ({ scene: undefined as unknown }));
vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {
    constructor() { runtime.scene = this; }
  },
}));

beforeEach(() => { vi.useFakeTimers({ toFake: ['performance'] }); });
afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

describe('retained platform arrival under a shared calendar', () => {
  it.each([
    { direction: 'forward', target: 905_000 },
    { direction: 'backward', target: 485_000 },
  ])('preserves the remaining door interval through a $direction source correction', ({ target }) => {
    for (const elapsed of [1_499, 1_500]) {
      const clock = new GameClock();
      clock.run(40_500);
      const game = new FakeGame({
        room: 'samgori', from: 'firstTrain', kimonoOn: true,
        arrival: { train: 'firstTrain', boardedAt: 'varketili', startedMs: 490_000 },
      }, { clock });
      walkTo(game, 'trainDoor');
      const state = { epoch: '0123456789abcdef0123456789abcdef', sequence: 1, mode: 'shared', gameTimeMs: target } as const;
      clock.applySession(state);
      game.resize(game.window);
      vi.advanceTimersByTime(3_000);
      clock.applySession({ ...state, sequence: 2, gameTimeMs: target + 1_000 });
      vi.advanceTimersByTime(3 * (elapsed - 1_000));
      game.resize(game.window);
      expect(clock.worldTime()).toEqual({ totalMs: target + elapsed, elapsedMs: 13_500 + elapsed, mode: 'shared' });
      tapHand(game, 'trainDoor');
      game.run(1_000);
      const expected = elapsed === 1_499 ? 'firstTrain' : 'firstTrainBack';
      expect(game.opened, `elapsed game time ${elapsed}`).toEqual([expected]);
      expect(game.room).toBe(expected);
    }
  });

  it('preserves the actual arrival when source correction occurs after restart data is handed off', () => {
    const clock = new GameClock();
    clock.run(30_000);
    const game = new FakeGame({ room: 'firstTrain', from: 'varketili', kimonoOn: true }, { clock });
    walkTo(game, 'trainDoor');
    clock.run(10_500);
    game.run(20);
    const scene = runtime.scene;
    expect(scene).toBeInstanceOf(TrainingScene);
    if (!(scene instanceof TrainingScene)) return;
    const restart = scene.scene.restart.bind(scene.scene);
    vi.spyOn(scene.scene, 'restart').mockImplementation((data) => {
      const result = restart(data);
      if (data !== null && typeof data === 'object' && 'room' in data && data.room === 'samgori') {
        clock.applySession({ epoch: '0123456789abcdef0123456789abcdef', sequence: 1, mode: 'shared', gameTimeMs: 905_000 });
      }
      return result;
    });
    tapHand(game, 'trainDoor');
    game.run(1_000);
    expect(game.room).toBe('samgori');
    expect(clock.worldTime()).toEqual({ totalMs: 905_000, elapsedMs: 13_500, mode: 'shared' });
    walkTo(game, 'trainDoor');
    tapHand(game, 'trainDoor');
    game.run(1_000);
    expect(game.opened).toEqual(['samgori', 'firstTrain']);
    expect(game.room).toBe('firstTrain');
  });
});

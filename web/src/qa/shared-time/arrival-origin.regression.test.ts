import { afterEach, beforeEach, expect, it, vi } from 'vitest';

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

it('carries a nonzero arrival origin through a backward queued correction and repeated consumers', () => {
  const clock = new GameClock();
  clock.run(30_000);
  const state = { epoch: '0123456789abcdef0123456789abcdef', sequence: 1, mode: 'shared', gameTimeMs: 900_000 } as const;
  clock.applySession(state);
  expect(clock.rebaseMs()).toBe(410_000);
  const game = new FakeGame({ room: 'firstTrain', from: 'varketili', kimonoOn: true }, { clock });
  walkTo(game, 'trainDoor');
  for (const sequence of [2, 3, 4]) {
    vi.advanceTimersByTime(3_000);
    clock.applySession({ ...state, sequence, gameTimeMs: 900_000 + (sequence - 1) * 1_000 });
  }
  vi.advanceTimersByTime(1_500);
  game.run(20);
  const scene = runtime.scene;
  expect(scene).toBeInstanceOf(TrainingScene);
  if (!(scene instanceof TrainingScene)) return;
  const restart = scene.scene.restart.bind(scene.scene);
  let captured = false;
  vi.spyOn(scene.scene, 'restart').mockImplementation((data) => {
    const result = restart(data);
    if (data !== null && typeof data === 'object' && 'room' in data && data.room === 'samgori') {
      expect(data).toMatchObject({ arrival: { train: 'firstTrain', boardedAt: 'varketili', startedMs: 900_000, rebaseMs: 410_000 } });
      captured = true;
      clock.disconnect();
      clock.applySession({ epoch: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', sequence: 1, mode: 'shared', gameTimeMs: 485_000 });
    }
    return result;
  });
  tapHand(game, 'trainDoor');
  game.run(1_000);
  expect(captured).toBe(true);
  expect(game.room).toBe('samgori');
  for (let repeat = 0; repeat < 4; repeat += 1) {
    game.resize(game.window);
    game.run(20);
  }
  expect(clock.rebaseMs()).toBe(-8_500);
  expect(clock.worldTime()).toEqual({ totalMs: 485_000, elapsedMs: 13_500, mode: 'shared' });
  walkTo(game, 'trainDoor');
  tapHand(game, 'trainDoor');
  game.run(1_000);
  expect(game.opened).toEqual(['samgori', 'firstTrain']);
  expect(game.room).toBe('firstTrain');
});

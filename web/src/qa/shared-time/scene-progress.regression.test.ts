import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GameClock } from '../../game-clock';
import { TrainingScene } from '../../scenes/training';
import { FakeGame } from '../club-entrance/fake-game';
import { goThrough, tapHand, walkTo } from '../metro-stops/moves';

const runtime = vi.hoisted(() => ({ scene: undefined as unknown }));
vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {
    constructor() { runtime.scene = this; }
  },
}));

beforeEach(() => { vi.useFakeTimers({ toFake: ['performance'] }); });
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('source-corrected activity state', () => {
  it('carries the remaining cooking duration through forward and backward corrections and room restarts', () => {
    const clock = new GameClock();
    clock.run(3_000);
    const game = new FakeGame({ room: 'kitchen', from: 'hall', cooking: { dish: 'pie', startedMs: 480_000, rebaseMs: 0 } }, { clock });
    const scene = runtime.scene;
    expect(scene).toBeInstanceOf(TrainingScene);
    if (!(scene instanceof TrainingScene)) return;
    const restart = vi.spyOn(scene.scene, 'restart');
    clock.applySession({ epoch: '0123456789abcdef0123456789abcdef', sequence: 1, mode: 'shared', gameTimeMs: 900_000 });
    game.run(20);
    goThrough(game, 'left', 'hall');
    expect(restart.mock.calls.at(-1)?.[0]).toMatchObject({
      room: 'hall', cooking: { dish: 'pie', startedMs: 899_000, rebaseMs: 419_000 },
    });
    const returnToKitchen = vi.spyOn(scene.scene, 'restart');
    clock.disconnect();
    clock.run(3_000);
    clock.applySession({ epoch: 'abcdef0123456789abcdef0123456789', sequence: 1, mode: 'shared', gameTimeMs: 480_000 });
    game.run(20);
    goThrough(game, 'right', 'kitchen');
    expect(returnToKitchen.mock.calls.at(-1)?.[0]).toMatchObject({
      room: 'kitchen', cooking: { dish: 'pie', startedMs: 478_000, rebaseMs: -2_000 },
    });
    expect(clock.totalMs()).toBe(480_000);
  });

  it('does not complete a train leg when resize arrives between a calendar correction and the next update', () => {
    const clock = new GameClock();
    const game = new FakeGame({ room: 'firstTrain', from: 'varketili', kimonoOn: true }, { clock });
    walkTo(game, 'trainDoor');
    clock.run(3_000);
    game.run(20);
    clock.applySession({ epoch: '0123456789abcdef0123456789abcdef', sequence: 1, mode: 'shared', gameTimeMs: 900_000 });
    game.resize(game.window);
    tapHand(game, 'trainDoor');
    game.run(1_000);
    expect(game.opened).toEqual([]);
    expect(game.room).toBe('firstTrain');
  });
});

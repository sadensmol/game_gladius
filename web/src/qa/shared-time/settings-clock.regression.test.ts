import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GameClock } from '../../game-clock';

const SHARED = { epoch: '0123456789abcdef0123456789abcdef', sequence: 1, mode: 'shared', gameTimeMs: 900_000 } as const;

beforeEach(() => { vi.useFakeTimers({ toFake: ['performance'] }); });
afterEach(() => { vi.useRealTimers(); });

describe('retained settings and the common clock', () => {
  it.each([
    { activity: 'nap', endpoint: 540_000, remainingRealMs: 750 },
    { activity: 'night', endpoint: 1_920_000, remainingRealMs: 3_750 },
  ] as const)('retains the original solo $activity endpoint through repeated settings pauses', ({ activity, endpoint, remainingRealMs }) => {
    const clock = new GameClock();
    if (activity === 'nap') clock.nap();
    else clock.fallAsleep();
    clock.run(250);
    const before = clock.worldTime();
    for (let visit = 0; visit < 2; visit += 1) {
      clock.setPaused(true);
      vi.advanceTimersByTime(9_000);
      clock.run(9_000);
      expect(clock.worldTime()).toEqual(before);
      clock.setPaused(false);
    }
    clock.run(remainingRealMs);
    expect(clock.worldTime()).toEqual({ totalMs: endpoint, elapsedMs: endpoint - 480_000, mode: 'solo' });
    clock.run(3_000);
    expect(clock.totalMs()).toBe(endpoint + 1_000);
  });

  it('continues shared duration during settings and never revives a cancelled solo night after offline return', () => {
    const clock = new GameClock();
    clock.fallAsleep();
    clock.run(250);
    clock.setPaused(true);
    clock.applySession(SHARED);
    vi.advanceTimersByTime(3_000);
    clock.run(36_000);
    expect(clock.worldTime()).toEqual({ totalMs: 901_000, elapsedMs: 91_000, mode: 'shared' });
    clock.disconnect();
    clock.run(36_000);
    expect(clock.worldTime()).toEqual({ totalMs: 901_000, elapsedMs: 91_000, mode: 'solo' });
    clock.applySession({ ...SHARED, epoch: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', gameTimeMs: 480_000 });
    expect(clock.worldTime()).toEqual({ totalMs: 480_000, elapsedMs: 91_000, mode: 'shared' });
    vi.advanceTimersByTime(3_000);
    expect(clock.worldTime()).toEqual({ totalMs: 481_000, elapsedMs: 92_000, mode: 'shared' });
    clock.disconnect();
    clock.setPaused(false);
    clock.wakeUp();
    clock.run(3_000);
    expect(clock.worldTime()).toEqual({ totalMs: 482_000, elapsedMs: 93_000, mode: 'solo' });
  });
});

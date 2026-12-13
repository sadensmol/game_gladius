import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GameClock } from '../../game-clock';
import type { SessionState } from '../../meet/wire';

const SHARED: SessionState = { epoch: '0123456789abcdef0123456789abcdef', sequence: 1, mode: 'shared', gameTimeMs: 900_000 };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance', 'Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('world clock', () => {
  it('samples the solo calendar and twelve game minutes without read-driven advancement', () => {
    const clock = new GameClock();
    const first = clock.worldTime();
    expect(first).toEqual({ totalMs: 480_000, elapsedMs: 0, mode: 'solo' });
    clock.run(36_000);
    expect(clock.worldTime()).toEqual({ totalMs: 492_000, elapsedMs: 12_000, mode: 'solo' });
    expect(clock.totalMs()).toBe(492_000);
    for (let read = 0; read < 5; read += 1) {
      expect(clock.worldTime()).toEqual({ totalMs: 492_000, elapsedMs: 12_000, mode: 'solo' });
    }
    expect(first).toEqual({ totalMs: 480_000, elapsedMs: 0, mode: 'solo' });
  });

  it('counts intended solo rest and wake jumps as duration but not paused presentation time', () => {
    const clock = new GameClock();
    vi.advanceTimersByTime(36_000);
    clock.nap();
    clock.run(500);
    clock.wakeUp();
    clock.setPace(4);
    clock.run(3_000);
    expect(clock.worldTime()).toEqual({ totalMs: 544_000, elapsedMs: 64_000, mode: 'solo' });
  });

  it('advances shared world time without scene updates during a local pause', () => {
    const clock = new GameClock();
    clock.applySession(SHARED);
    vi.advanceTimersByTime(3_000);
    expect(clock.shared()).toBe(true);
    expect(clock.worldTime()).toEqual({ totalMs: 901_000, elapsedMs: 1_000, mode: 'shared' });
    expect(clock.totalMs()).toBe(901_000);
  });

  it.each(['sleep', 'kimono rest', 'wake', 'train seat'] as const)('keeps the normal shared rate through %s', (activity) => {
    const clock = new GameClock();
    clock.applySession(SHARED);
    if (activity === 'sleep') clock.fallAsleep();
    if (activity === 'kimono rest') clock.nap();
    if (activity === 'wake') clock.wakeUp();
    if (activity === 'train seat') clock.setPace(4);
    vi.advanceTimersByTime(3_000);
    clock.run(3_000);
    expect(clock.worldTime()).toEqual({ totalMs: 901_000, elapsedMs: 1_000, mode: 'shared' });
    expect(clock.totalMs()).toBe(901_000);
  });

  it('reports signed calendar rebases while preserving elapsed duration through reconnect', () => {
    const clock = new GameClock();
    clock.run(3_000);
    clock.applySession(SHARED);
    expect(clock.rebaseMs()).toBe(419_000);
    expect(clock.worldTime()).toEqual({ totalMs: 900_000, elapsedMs: 1_000, mode: 'shared' });
    vi.advanceTimersByTime(3_000);
    clock.disconnect();
    expect(clock.worldTime()).toEqual({ totalMs: 901_000, elapsedMs: 2_000, mode: 'solo' });
    clock.run(6_000);
    clock.applySession({ ...SHARED, epoch: 'abcdef0123456789abcdef0123456789', gameTimeMs: 480_000 });
    expect(clock.worldTime()).toEqual({ totalMs: 480_000, elapsedMs: 4_000, mode: 'shared' });
    expect(clock.rebaseMs()).toBe(-4_000);
  });

  it('cancels an unfinished solo night on promotion without completing it after demotion', () => {
    const clock = new GameClock();
    clock.fallAsleep();
    clock.run(500);
    clock.applySession(SHARED);
    clock.wakeUp();
    clock.applySession({ ...SHARED, sequence: 2, mode: 'solo' });
    clock.wakeUp();
    clock.run(3_000);
    expect(clock.totalMs()).toBe(901_000);
    expect(clock.worldTime()).toEqual({ totalMs: 901_000, elapsedMs: 181_000, mode: 'solo' });
  });

  it('rejects duplicate and stale shared sequences without crediting calendar jumps as duration', () => {
    const clock = new GameClock();
    clock.applySession({ ...SHARED, sequence: 4 });
    clock.applySession({ ...SHARED, sequence: 3, gameTimeMs: 4_000_000 });
    clock.applySession({ ...SHARED, sequence: 4, gameTimeMs: 5_000_000 });
    expect(clock.worldTime()).toEqual({ totalMs: 900_000, elapsedMs: 0, mode: 'shared' });
    expect(clock.rebaseMs()).toBe(420_000);
  });

  it('keeps elapsed duration through forward and backward source corrections and repeated reads', () => {
    const clock = new GameClock();
    clock.run(36_000);
    clock.applySession({ ...SHARED, gameTimeMs: 4_000_000 });
    expect(clock.worldTime()).toEqual({ totalMs: 4_000_000, elapsedMs: 12_000, mode: 'shared' });
    clock.disconnect();
    clock.applySession({ ...SHARED, epoch: 'abcdef0123456789abcdef0123456789', gameTimeMs: 480_000 });
    for (let read = 0; read < 5; read += 1) {
      expect(clock.worldTime()).toEqual({ totalMs: 480_000, elapsedMs: 12_000, mode: 'shared' });
    }
  });
});

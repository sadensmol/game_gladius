import { describe, expect, it } from 'vitest';

import { GameClock } from './game-clock';

// of real time: a game minute takes three seconds
const MINUTE_MS = 3_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const FRAMES_PER_SECOND = 60;
// from the start, Monday 8:00
const TO_13_20_MS = 5 * HOUR_MS + 20 * MINUTE_MS;
const TO_SUNDAY_23_30_MS = 6 * DAY_MS + 15 * HOUR_MS + 30 * MINUTE_MS;

// a clock that has run this long since the start, Monday 8:00
function clockAfter(realMs: number): GameClock {
  const clock = new GameClock();
  clock.run(realMs);
  return clock;
}

function momentOf(clock: GameClock): string {
  const { hour, minute } = clock.time();
  return `${clock.weekday()} ${hour}:${String(minute).padStart(2, '0')}`;
}

describe('GameClock, the nap', () => {
  it('runs one hour in one real second, and does not jump', () => {
    const clock = clockAfter(TO_13_20_MS);

    clock.nap();
    expect(momentOf(clock), 'right after lying down').toBe('monday 13:20');

    clock.run(500);
    expect(momentOf(clock), 'half a second later').toBe('monday 13:50');

    clock.run(500);
    expect(momentOf(clock), 'a second later').toBe('monday 14:20');
  });

  it('ends exactly one hour later, in short frames and in one long frame', () => {
    const shortFrames = clockAfter(TO_13_20_MS);
    shortFrames.nap();
    for (let frame = 0; frame < 1.05 * FRAMES_PER_SECOND; frame += 1) {
      shortFrames.run(1_000 / FRAMES_PER_SECOND);
    }
    expect(momentOf(shortFrames), 'short frames').toBe('monday 14:20');

    const longFrame = clockAfter(TO_13_20_MS);
    longFrame.nap();
    longFrame.run(10_000);
    expect(momentOf(longFrame), 'one long frame').toBe('monday 14:20');
  });

  it('runs at the everyday speed after the hour, and keeps the time when it wakes up then', () => {
    const clock = clockAfter(TO_13_20_MS);
    clock.nap();
    clock.run(1_000);

    clock.run(5 * MINUTE_MS);
    expect(momentOf(clock), 'five minutes after the hour').toBe('monday 14:25');

    clock.wakeUp();
    expect(momentOf(clock), 'awake').toBe('monday 14:25');

    clock.run(MINUTE_MS);
    expect(momentOf(clock), 'a minute later').toBe('monday 14:26');
  });

  it('passes the whole hour at once when it wakes up early', () => {
    for (const restedMs of [0, 500]) {
      const clock = clockAfter(TO_13_20_MS);
      clock.nap();
      clock.run(restedMs);

      clock.wakeUp();
      expect(momentOf(clock), `awake after ${restedMs} ms`).toBe('monday 14:20');

      clock.run(MINUTE_MS);
      expect(momentOf(clock), `a minute after ${restedMs} ms`).toBe('monday 14:21');
    }
  });

  it('goes over midnight from Sunday to Monday, and passes one more hour the next time', () => {
    const clock = clockAfter(TO_SUNDAY_23_30_MS);
    expect(momentOf(clock), 'before the nap').toBe('sunday 23:30');

    clock.nap();
    clock.run(1_000);
    expect(momentOf(clock), 'after the first nap').toBe('monday 0:30');

    clock.nap();
    clock.run(1_000);
    expect(momentOf(clock), 'after the second nap').toBe('monday 1:30');
  });

  it('keeps the length and the speed of a night after a nap, and of a nap after a night', () => {
    const clock = clockAfter(TO_13_20_MS);
    clock.nap();
    clock.wakeUp();
    expect(momentOf(clock), 'after the nap').toBe('monday 14:20');

    clock.fallAsleep();
    clock.run(1_000);
    expect(momentOf(clock), 'in the night').toBe('monday 20:20');
    clock.run(10_000);
    expect(momentOf(clock), 'after the night').toBe('tuesday 8:00');

    clock.nap();
    clock.run(500);
    expect(momentOf(clock), 'in the next nap').toBe('tuesday 8:30');
    clock.run(500);
    expect(momentOf(clock), 'after the next nap').toBe('tuesday 9:00');
  });
});

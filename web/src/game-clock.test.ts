import { describe, expect, it, afterEach, beforeEach, vi } from 'vitest';
import { type ClockTime, GameClock, type Weekday } from './game-clock';
import { type SessionState } from './meet/wire';

describe('game-clock', () => {
// of real time: a game minute takes three seconds
const MINUTE_MS = 3_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;
const FRAMES_PER_SECOND = 60;
const MORNING: ClockTime = { hour: 8, minute: 0 };

type Moment = { readonly day: Weekday; readonly time: ClockTime };

// a clock that has run this long since the start, Monday 8:00
function clockAfter(realMs: number): GameClock {
  const clock = new GameClock();
  clock.run(realMs);
  return clock;
}

// one frame, longer than any night
function sleepThrough(clock: GameClock): void {
  clock.fallAsleep();
  clock.run(60_000);
}

function momentOf(clock: GameClock): Moment {
  return { day: clock.weekday(), time: clock.time() };
}

describe('GameClock', () => {
  it('starts on Monday at 8:00', () => {
    expect(momentOf(new GameClock())).toEqual({ day: 'monday', time: MORNING });
  });

  it('moves one minute on each three real seconds (TECH-129 AC1)', () => {
    expect(momentOf(clockAfter(3_000)), 'after 3 seconds').toEqual({ day: 'monday', time: { hour: 8, minute: 1 } });
    expect(momentOf(clockAfter(90_000)), 'after 90 seconds').toEqual({ day: 'monday', time: { hour: 8, minute: 30 } });
  });

  it('adds up parts of a minute from short frames, and shows only whole minutes', () => {
    const clock = new GameClock();

    clock.run(1_200);
    clock.run(1_200);
    expect(momentOf(clock), 'before the first three seconds').toEqual({ day: 'monday', time: MORNING });

    clock.run(1_200);
    expect(momentOf(clock), 'after the first three seconds').toEqual({ day: 'monday', time: { hour: 8, minute: 1 } });

    // 91.5 seconds end far from a whole minute, so a rounding of the frames cannot decide it
    for (let frame = 0; frame < 91.5 * FRAMES_PER_SECOND; frame += 1) {
      clock.run(1_000 / FRAMES_PER_SECOND);
    }
    expect(momentOf(clock), 'after 90 seconds of frames').toEqual({ day: 'monday', time: { hour: 8, minute: 31 } });
  });

  it('starts the next day after 23:59', () => {
    const clock = clockAfter(16 * HOUR_MS - MINUTE_MS);
    expect(momentOf(clock)).toEqual({ day: 'monday', time: { hour: 23, minute: 59 } });

    clock.run(MINUTE_MS);

    expect(momentOf(clock)).toEqual({ day: 'tuesday', time: { hour: 0, minute: 0 } });
  });

  it('goes from Sunday to Monday, and on through the next weeks', () => {
    const clock = clockAfter(6 * DAY_MS + 16 * HOUR_MS - MINUTE_MS);
    expect(momentOf(clock)).toEqual({ day: 'sunday', time: { hour: 23, minute: 59 } });

    clock.run(MINUTE_MS);
    expect(momentOf(clock)).toEqual({ day: 'monday', time: { hour: 0, minute: 0 } });

    clock.run(3 * 7 * DAY_MS + 2 * DAY_MS);
    expect(momentOf(clock), 'three weeks and two days later').toEqual({ day: 'wednesday', time: { hour: 0, minute: 0 } });
  });

  it('has a training on Tuesday and Thursday at 10:00, on Saturday at 17:00, and on no other day', () => {
    const week = Array.from({ length: 7 }, (_, day) => clockAfter(day * DAY_MS)).map((clock) => [clock.weekday(), clock.trainingTime()]);

    expect(week).toEqual([
      ['monday', undefined],
      ['tuesday', { hour: 10, minute: 0 }],
      ['wednesday', undefined],
      ['thursday', { hour: 10, minute: 0 }],
      ['friday', undefined],
      ['saturday', { hour: 17, minute: 0 }],
      ['sunday', undefined],
    ]);
  });

  it('keeps the training of the day until midnight, also after its hour', () => {
    const clock = clockAfter(DAY_MS + 16 * HOUR_MS - MINUTE_MS);
    expect([momentOf(clock), clock.trainingTime()]).toEqual([{ day: 'tuesday', time: { hour: 23, minute: 59 } }, { hour: 10, minute: 0 }]);

    clock.run(MINUTE_MS);

    expect([clock.weekday(), clock.trainingTime()]).toEqual(['wednesday', undefined]);
  });

  it('sleeps until 8:00 of the next day, from the morning and from the last minute of a day', () => {
    const morning = new GameClock();
    expect(momentOf(morning), 'before the night').toEqual({ day: 'monday', time: MORNING });
    sleepThrough(morning);
    expect(momentOf(morning), 'from Monday 8:00').toEqual({ day: 'tuesday', time: MORNING });

    const night = clockAfter(16 * HOUR_MS - MINUTE_MS);
    sleepThrough(night);
    expect(momentOf(night), 'from Monday 23:59').toEqual({ day: 'tuesday', time: MORNING });
  });

  it('sleeps until the next calendar day after midnight too, and from Sunday to Monday', () => {
    const afterMidnight = clockAfter(16 * HOUR_MS + 30 * MINUTE_MS);
    expect(momentOf(afterMidnight), 'before the night').toEqual({ day: 'tuesday', time: { hour: 0, minute: 30 } });
    sleepThrough(afterMidnight);
    expect(momentOf(afterMidnight), 'from Tuesday 0:30').toEqual({ day: 'wednesday', time: MORNING });

    const sunday = clockAfter(6 * DAY_MS);
    sleepThrough(sunday);
    expect(momentOf(sunday), 'from Sunday 8:00').toEqual({ day: 'monday', time: MORNING });
  });

  it('runs on from 8:00 after the night', () => {
    const clock = clockAfter(5 * HOUR_MS);
    expect(momentOf(clock), 'before the night').toEqual({ day: 'monday', time: { hour: 13, minute: 0 } });
    sleepThrough(clock);

    clock.run(15 * MINUTE_MS);

    expect(momentOf(clock)).toEqual({ day: 'tuesday', time: { hour: 8, minute: 15 } });
  });

  it('runs six hours on each real second of the night, through midnight, and does not jump', () => {
    const clock = new GameClock();
    expect(momentOf(clock), 'before the night').toEqual({ day: 'monday', time: MORNING });

    clock.fallAsleep();
    expect(momentOf(clock), 'right after it fell asleep').toEqual({ day: 'monday', time: MORNING });

    for (const [day, hour] of [
      ['monday', 14],
      ['monday', 20],
      ['tuesday', 2],
      ['tuesday', 8],
    ] as const) {
      clock.run(1_000);
      expect(momentOf(clock)).toEqual({ day, time: { hour, minute: 0 } });
    }
  });

  it('ends the night exactly at 8:00, also in short frames, and then runs at the everyday speed', () => {
    const clock = clockAfter(37 * MINUTE_MS);
    expect(momentOf(clock), 'before the night').toEqual({ day: 'monday', time: { hour: 8, minute: 37 } });

    clock.fallAsleep();
    // 23 hours and 23 minutes take 3.9 seconds, so the night ends in the middle of a frame
    for (let frame = 0; frame < 3.95 * FRAMES_PER_SECOND; frame += 1) {
      clock.run(1_000 / FRAMES_PER_SECOND);
    }
    expect(momentOf(clock), 'at the end of the night').toEqual({ day: 'tuesday', time: MORNING });

    clock.run(90 * MINUTE_MS);
    expect(momentOf(clock), 'in the morning').toEqual({ day: 'tuesday', time: { hour: 9, minute: 30 } });
  });

  it('wakes up at 8:00 of the next day at once during the night, and then runs at the everyday speed', () => {
    const clock = new GameClock();
    expect(momentOf(clock), 'before the night').toEqual({ day: 'monday', time: MORNING });
    clock.fallAsleep();
    clock.run(1_000);

    clock.wakeUp();
    expect(momentOf(clock), 'awake').toEqual({ day: 'tuesday', time: MORNING });

    clock.run(MINUTE_MS);
    expect(momentOf(clock), 'a minute later').toEqual({ day: 'tuesday', time: { hour: 8, minute: 1 } });
  });

  it('wakes up in the morning of the same night when it is past midnight', () => {
    const clock = new GameClock();
    expect(momentOf(clock), 'before the night').toEqual({ day: 'monday', time: MORNING });
    clock.fallAsleep();
    clock.run(3_000);
    expect(momentOf(clock), 'past midnight').toEqual({ day: 'tuesday', time: { hour: 2, minute: 0 } });

    clock.wakeUp();

    expect(momentOf(clock), 'awake').toEqual({ day: 'tuesday', time: MORNING });
  });

  it('keeps the time when it wakes up after the night has ended, and a second time', () => {
    const clock = new GameClock();
    expect(momentOf(clock), 'before the night').toEqual({ day: 'monday', time: MORNING });
    sleepThrough(clock);
    clock.run(5 * MINUTE_MS);

    for (const time of ['the first time', 'the second time']) {
      clock.wakeUp();
      expect(momentOf(clock), `awake ${time}`).toEqual({ day: 'tuesday', time: { hour: 8, minute: 5 } });
    }
  });
});
});

describe('game-clock-nap', () => {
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
});

describe('game-clock-speed', () => {
const FRAMES_PER_SECOND = 60;

function momentOf(clock: GameClock): string {
  const { hour, minute } = clock.time();
  return `${clock.weekday()} ${hour}:${String(minute).padStart(2, '0')}`;
}

// three real seconds to the next minute: just before it, and just after it
function expectEverydaySpeed(clock: GameClock, now: string, next: string): void {
  clock.run(2_900);
  expect(momentOf(clock), 'just before three real seconds').toBe(now);

  clock.run(200);
  expect(momentOf(clock), 'just after three real seconds').toBe(next);
}

function runFrames(clock: GameClock, seconds: number): void {
  for (let frame = 0; frame < seconds * FRAMES_PER_SECOND; frame += 1) {
    clock.run(1_000 / FRAMES_PER_SECOND);
  }
}

describe('GameClock, the speed after a rest', () => {
  it('passes a whole day in four real seconds asleep, and then one minute in three (TECH-129 AC2)', () => {
    const clock = new GameClock();
    clock.fallAsleep();
    clock.run(3_900);
    expect(momentOf(clock), 'at the end of the night').toBe('tuesday 7:24');

    clock.run(100);
    expect(momentOf(clock), 'after the night').toBe('tuesday 8:00');
    expectEverydaySpeed(clock, 'tuesday 8:00', 'tuesday 8:01');
  });

  it('slows down after a night that ends early, or in short frames (TECH-129 AC2)', () => {
    const early = new GameClock();
    early.fallAsleep();
    early.run(1_000);
    early.wakeUp();
    expectEverydaySpeed(early, 'tuesday 8:00', 'tuesday 8:01');

    const inFrames = new GameClock();
    inFrames.fallAsleep();
    runFrames(inFrames, 4.1);
    runFrames(inFrames, 4.5);
    expect(momentOf(inFrames), 'four and a half seconds after the night').toBe('tuesday 8:01');
  });

  it('passes one hour in one real second of rest, and then one minute in three (TECH-129 AC3)', () => {
    const clock = new GameClock();
    clock.nap();
    clock.run(900);
    expect(momentOf(clock), 'at the end of the rest').toBe('monday 8:54');

    clock.run(100);
    expect(momentOf(clock), 'after the rest').toBe('monday 9:00');
    expectEverydaySpeed(clock, 'monday 9:00', 'monday 9:01');
  });

  it('slows down after a rest that ends early, or in short frames (TECH-129 AC3)', () => {
    const early = new GameClock();
    early.nap();
    early.run(500);
    early.wakeUp();
    expectEverydaySpeed(early, 'monday 9:00', 'monday 9:01');

    const inFrames = new GameClock();
    inFrames.nap();
    runFrames(inFrames, 1.1);
    runFrames(inFrames, 4.5);
    expect(momentOf(inFrames), 'four and a half seconds after the rest').toBe('monday 9:01');
  });
});
});

describe('clock-session', () => {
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
});

describe('settings-clock', () => {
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
});

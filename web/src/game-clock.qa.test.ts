import { describe, expect, it } from 'vitest';

import { type ClockTime, GameClock, type Weekday } from './game-clock';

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

import { describe, expect, it } from 'vitest';

import { type ClockTime, GameClock, type Weekday } from './game-clock';

// one real second is one game minute
const MINUTE_MS = 1_000;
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

function momentOf(clock: GameClock): Moment {
  return { day: clock.weekday(), time: clock.time() };
}

describe('GameClock', () => {
  it('starts on Monday at 8:00', () => {
    expect(momentOf(new GameClock())).toEqual({ day: 'monday', time: MORNING });
  });

  it('moves one minute on each real second', () => {
    expect(momentOf(clockAfter(MINUTE_MS))).toEqual({ day: 'monday', time: { hour: 8, minute: 1 } });
    expect(momentOf(clockAfter(90 * MINUTE_MS))).toEqual({ day: 'monday', time: { hour: 9, minute: 30 } });
  });

  it('adds up parts of a minute from short frames, and shows only whole minutes', () => {
    const clock = new GameClock();

    clock.run(400);
    clock.run(400);
    expect(momentOf(clock), 'before the first second').toEqual({ day: 'monday', time: MORNING });

    clock.run(400);
    expect(momentOf(clock), 'after the first second').toEqual({ day: 'monday', time: { hour: 8, minute: 1 } });

    // 30.5 seconds end far from a whole minute, so a rounding of the frames cannot decide it
    for (let frame = 0; frame < 30.5 * FRAMES_PER_SECOND; frame += 1) {
      clock.run(1_000 / FRAMES_PER_SECOND);
    }
    expect(momentOf(clock), 'after 30 seconds of frames').toEqual({ day: 'monday', time: { hour: 8, minute: 31 } });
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
    morning.sleepUntilMorning();
    expect(momentOf(morning), 'from Monday 8:00').toEqual({ day: 'tuesday', time: MORNING });

    const night = clockAfter(16 * HOUR_MS - MINUTE_MS);
    night.sleepUntilMorning();
    expect(momentOf(night), 'from Monday 23:59').toEqual({ day: 'tuesday', time: MORNING });
  });

  it('sleeps until the next calendar day after midnight too, and from Sunday to Monday', () => {
    const afterMidnight = clockAfter(16 * HOUR_MS + 30 * MINUTE_MS);
    afterMidnight.sleepUntilMorning();
    expect(momentOf(afterMidnight), 'from Tuesday 0:30').toEqual({ day: 'wednesday', time: MORNING });

    const sunday = clockAfter(6 * DAY_MS);
    sunday.sleepUntilMorning();
    expect(momentOf(sunday), 'from Sunday 8:00').toEqual({ day: 'monday', time: MORNING });
  });

  it('runs on from 8:00 after the night', () => {
    const clock = clockAfter(5 * HOUR_MS);
    clock.sleepUntilMorning();

    clock.run(15 * MINUTE_MS);

    expect(momentOf(clock)).toEqual({ day: 'tuesday', time: { hour: 8, minute: 15 } });
  });
});

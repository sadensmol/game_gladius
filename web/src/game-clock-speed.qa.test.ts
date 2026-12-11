import { describe, expect, it } from 'vitest';

import { GameClock } from './game-clock';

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

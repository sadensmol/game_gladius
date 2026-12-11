import { type ClockTime, GameClock, type Weekday } from '../../game-clock';

// smaller than a minute of the game at any speed of the clock
const STEP_MS = 100;
const MAX_STEPS = 1_000_000;
const HOURS_IN_A_WEEK = 7 * 24;

// also past a midnight
export function runUntil(clock: GameClock, hour: number, minute: number): void {
  const isThere = ({ hour: nowHour, minute: nowMinute }: ClockTime): boolean => nowHour === hour && nowMinute === minute;
  for (let step = 0; step < MAX_STEPS && !isThere(clock.time()); step += 1) {
    clock.run(STEP_MS);
  }
  if (!isThere(clock.time())) {
    throw new Error(`the clock does not come to ${hour}:${minute}`);
  }
}

// the first such moment of the game, which starts on Monday at 8:00
export function clockAt(weekday: Weekday, hour: number, minute = 0): GameClock {
  const clock = new GameClock();
  for (let hours = 0; hours < HOURS_IN_A_WEEK && !(clock.weekday() === weekday && clock.time().hour === hour); hours += 1) {
    clock.nap();
    clock.wakeUp();
  }
  runUntil(clock, hour, minute);
  return clock;
}

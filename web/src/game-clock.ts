// the key in the game registry
export const GAME_CLOCK_KEY = 'game-clock';

const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;

export type Weekday = (typeof WEEKDAYS)[number];

// 24 hours
export type ClockTime = { readonly hour: number; readonly minute: number };

// in real time
const MINUTE_MS = 1_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

const MORNING_MS = 8 * HOUR_MS;

const TRAININGS: Readonly<Partial<Record<Weekday, ClockTime>>> = {
  tuesday: { hour: 10, minute: 0 },
  thursday: { hour: 10, minute: 0 },
  saturday: { hour: 17, minute: 0 },
};

export class GameClock {
  // since the midnight before the first Monday
  private passedMs = MORNING_MS;

  weekday(): Weekday {
    return WEEKDAYS[Math.floor(this.passedMs / DAY_MS) % WEEKDAYS.length] ?? 'monday';
  }

  time(): ClockTime {
    const dayMs = this.passedMs % DAY_MS;
    return { hour: Math.floor(dayMs / HOUR_MS), minute: Math.floor((dayMs % HOUR_MS) / MINUTE_MS) };
  }

  trainingTime(): ClockTime | undefined {
    return TRAININGS[this.weekday()];
  }

  run(realMs: number): void {
    this.passedMs += realMs;
  }

  fallAsleep(): void {}

  wakeUp(): void {}

  // always the next calendar day, also after midnight
  sleepUntilMorning(): void {
    this.passedMs = (Math.floor(this.passedMs / DAY_MS) + 1) * DAY_MS + MORNING_MS;
  }
}

// the key in the game registry
export const GAME_CLOCK_KEY = 'game-clock';

const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;

export type Weekday = (typeof WEEKDAYS)[number];

// 24 hours
export type ClockTime = { readonly hour: number; readonly minute: number };

// in real time
export const MINUTE_MS = 1_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

const MORNING_MS = 8 * HOUR_MS;
// asleep, a real second is six hours
const NIGHT_SPEED = 360;
// in a nap, a real second is an hour
const NAP_SPEED = 60;

const TRAININGS: Readonly<Partial<Record<Weekday, ClockTime>>> = {
  tuesday: { hour: 10, minute: 0 },
  thursday: { hour: 10, minute: 0 },
  saturday: { hour: 17, minute: 0 },
};

// of the milliseconds since a midnight
export function clockTime(ms: number): ClockTime {
  const dayMs = ms % DAY_MS;
  return { hour: Math.floor(dayMs / HOUR_MS), minute: Math.floor((dayMs % HOUR_MS) / MINUTE_MS) };
}

export function timeText({ hour, minute }: ClockTime): string {
  return `${hour}:${String(minute).padStart(2, '0')}`;
}

export class GameClock {
  // since the midnight before the first Monday
  private passedMs = MORNING_MS;
  private pace = 1;
  // undefined while the character is awake
  private sleep: { readonly endMs: number; readonly speed: number } | undefined;

  weekday(): Weekday {
    return WEEKDAYS[Math.floor(this.passedMs / DAY_MS) % WEEKDAYS.length] ?? 'monday';
  }

  time(): ClockTime {
    return clockTime(this.passedMs);
  }

  // in milliseconds since midnight, finer than the minutes of time()
  dayMs(): number {
    return this.passedMs % DAY_MS;
  }

  trainingTime(): ClockTime | undefined {
    return TRAININGS[this.weekday()];
  }

  run(realMs: number): void {
    if (this.sleep === undefined) {
      this.passedMs += this.pace * realMs;
      return;
    }
    this.passedMs += this.sleep.speed * realMs;
    if (this.passedMs >= this.sleep.endMs) {
      this.wakeUp();
    }
  }

  // how many times as fast as usual the time runs while the character is awake
  setPace(pace: number): void {
    this.pace = pace;
  }

  // until the morning of the next calendar day, also after midnight
  fallAsleep(): void {
    this.sleep = { endMs: (Math.floor(this.passedMs / DAY_MS) + 1) * DAY_MS + MORNING_MS, speed: NIGHT_SPEED };
  }

  // for one hour
  nap(): void {
    this.sleep = { endMs: this.passedMs + HOUR_MS, speed: NAP_SPEED };
  }

  // a night or a nap always passes whole, however early the player ends it
  wakeUp(): void {
    this.passedMs = this.sleep?.endMs ?? this.passedMs;
    this.sleep = undefined;
  }
}

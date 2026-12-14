import type { SessionState } from './meet/wire';

// the key in the game registry
export const GAME_CLOCK_KEY = 'game-clock';

const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'] as const;

export type Weekday = (typeof WEEKDAYS)[number];

// 24 hours
export type ClockTime = { readonly hour: number; readonly minute: number };

export type WorldTime = {
  readonly totalMs: number;
  readonly elapsedMs: number;
  readonly mode: 'solo' | 'shared';
};

// in the time of the game clock
export const MINUTE_MS = 1_000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

const MORNING_MS = 8 * HOUR_MS;
// awake, a game minute takes three real seconds
const EVERYDAY_SPEED = 1 / 3;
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
  private paused = false;
  // since the midnight before the first Monday
  private passedMs = MORNING_MS;
  private pace = 1;
  // undefined while the character is awake
  private sleep: { readonly endMs: number; readonly speed: number } | undefined;
  private elapsed = 0;
  private correction = 0;
  private session: SessionState | undefined;
  private anchor: { readonly realMs: number; readonly gameMs: number } | undefined;

  applySession(state: SessionState, joinCalendarMs?: number): void {
    if (!/^[0-9a-f]{32}$/.test(state.epoch) || !Number.isSafeInteger(state.sequence) || state.sequence < 1 ||
      !Number.isFinite(state.gameTimeMs) || state.gameTimeMs < MORNING_MS || state.gameTimeMs > Number.MAX_SAFE_INTEGER ||
      (state.mode !== 'solo' && state.mode !== 'shared') ||
      (this.session?.epoch === state.epoch && state.sequence <= this.session.sequence)) return;
    this.sample();
    const previous = this.session;
    this.session = { ...state };
    if (previous === undefined && state.mode === 'solo' && state.gameTimeMs === joinCalendarMs) return;
    const continuation = previous?.epoch === state.epoch && previous.mode === 'shared' && state.mode === 'shared';
    const total = continuation ? Math.max(this.passedMs, state.gameTimeMs) : state.gameTimeMs;
    if (continuation) this.elapsed += total - this.passedMs;
    else this.correction += total - this.passedMs;
    this.passedMs = total;
    this.sleep = undefined;
    this.pace = 1;
    this.anchor = state.mode === 'shared' ? { realMs: performance.now(), gameMs: state.gameTimeMs } : undefined;
  }

  disconnect(): void {
    this.sample();
    this.session = undefined;
    this.anchor = undefined;
  }

  shared(): boolean {
    return this.session?.mode === 'shared';
  }

  rebaseMs(): number {
    return this.correction;
  }

  worldTime(): WorldTime {
    this.sample();
    return { totalMs: this.passedMs, elapsedMs: this.elapsed, mode: this.shared() ? 'shared' : 'solo' };
  }

  private sample(): void {
    if (this.anchor === undefined) return;
    const total = Math.min(Number.MAX_SAFE_INTEGER, this.anchor.gameMs + Math.min(3_000, Math.max(0, performance.now() - this.anchor.realMs)) / 3);
    const advance = Math.max(0, total - this.passedMs);
    this.passedMs += advance;
    this.elapsed += advance;
  }

  weekday(): Weekday {
    this.sample();
    return WEEKDAYS[Math.floor(this.passedMs / DAY_MS) % WEEKDAYS.length] ?? 'monday';
  }

  time(): ClockTime {
    this.sample();
    return clockTime(this.passedMs);
  }

  // in milliseconds since midnight, finer than the minutes of time()
  dayMs(): number {
    this.sample();
    return this.passedMs % DAY_MS;
  }

  // in milliseconds since the midnight before the first Monday
  totalMs(): number {
    this.sample();
    return this.passedMs;
  }

  trainingTime(): ClockTime | undefined {
    return TRAININGS[this.weekday()];
  }

  run(realMs: number): void {
    if (this.paused || this.shared() || !Number.isFinite(realMs) || realMs < 0) return;
    const before = this.passedMs;
    if (this.sleep === undefined) {
      this.passedMs += this.pace * EVERYDAY_SPEED * realMs;
      this.elapsed += this.passedMs - before;
      return;
    }
    this.passedMs = Math.min(this.sleep.endMs, this.passedMs + this.sleep.speed * realMs);
    this.elapsed += this.passedMs - before;
    if (this.passedMs >= this.sleep.endMs) {
      this.wakeUp();
    }
  }

  // how many times the everyday speed the time runs while the character is awake
  setPace(pace: number): void {
    if (this.shared() || !Number.isFinite(pace) || pace < 0) return;
    this.pace = pace;
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  // until the morning of the next calendar day, also after midnight
  fallAsleep(): void {
    if (this.shared()) return;
    this.sleep = { endMs: (Math.floor(this.passedMs / DAY_MS) + 1) * DAY_MS + MORNING_MS, speed: NIGHT_SPEED };
  }

  // for one hour
  nap(): void {
    if (this.shared()) return;
    this.sleep = { endMs: this.passedMs + HOUR_MS, speed: NAP_SPEED };
  }

  // a night or a nap always passes whole, however early the player ends it
  wakeUp(): void {
    if (this.shared()) return;
    this.elapsed += (this.sleep?.endMs ?? this.passedMs) - this.passedMs;
    this.passedMs = this.sleep?.endMs ?? this.passedMs;
    this.sleep = undefined;
  }
}

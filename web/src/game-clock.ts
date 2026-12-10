// the key in the game registry
export const GAME_CLOCK_KEY = 'game-clock';

export type Weekday = 'monday' | 'tuesday' | 'wednesday' | 'thursday' | 'friday' | 'saturday' | 'sunday';

// 24 hours
export type ClockTime = { readonly hour: number; readonly minute: number };

export class GameClock {
  weekday(): Weekday {
    return 'sunday';
  }

  time(): ClockTime {
    return { hour: 0, minute: 0 };
  }

  trainingTime(): ClockTime | undefined {
    return undefined;
  }

  run(_realMs: number): void {}

  sleepUntilMorning(): void {}
}

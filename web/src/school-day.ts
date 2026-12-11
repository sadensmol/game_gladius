export type SchoolTime = {
  readonly totalMs: number;
  readonly elapsedMs: number;
  readonly mode: 'solo' | 'shared';
};

export type SchoolClock = {
  readonly totalMs: () => number;
  readonly worldTime?: () => SchoolTime;
};

export type SchoolDay = {
  readonly day: number;
  readonly checkpoint: SchoolTime;
} & (
  | { readonly phase: 'travelling' }
  | { readonly phase: 'attending'; readonly arrival: 'onTime' | 'late'; readonly completed: 0 | 1 | 2 | 3 | 4 }
  | { readonly phase: 'complete'; readonly arrival: 'onTime' | 'late'; readonly completed: 5 }
);

export const SCHOOL_PLACE: { readonly id: string; readonly type: string; readonly access: string } = {
  id: '',
  type: '',
  access: '',
};

const EMPTY_SCHOOL_TIME: SchoolTime = { totalMs: 0, elapsedMs: 0, mode: 'solo' };
const EMPTY_SCHOOL_DAY: SchoolDay = { day: 0, checkpoint: EMPTY_SCHOOL_TIME, phase: 'travelling' };

export function readSchoolTime(_clock: SchoolClock): SchoolTime {
  return EMPTY_SCHOOL_TIME;
}

export function schoolDayAt(_time: SchoolTime, _previous?: SchoolDay): SchoolDay {
  return EMPTY_SCHOOL_DAY;
}

export function arriveAtSchool(_day: SchoolDay, _time: SchoolTime): SchoolDay {
  return EMPTY_SCHOOL_DAY;
}

export function completeSchoolLesson(_day: SchoolDay, _lessonIndex: 0 | 1 | 2 | 3 | 4): SchoolDay {
  return EMPTY_SCHOOL_DAY;
}

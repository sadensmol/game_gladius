import { MINUTE_MS } from './game-clock';

export type SchoolTime = {
  readonly totalMs: number;
  readonly elapsedMs: number;
  readonly mode: 'solo' | 'shared';
};

export type SchoolClock = {
  readonly totalMs: () => number;
  readonly worldTime?: () => SchoolTime;
};

export type SchoolLessonIndex = 0 | 1 | 2 | 3 | 4;

export type SchoolArea = 'hall' | 'classroomA' | 'classroomB' | 'cafe';

export type SchoolSlot = {
  readonly lessonIndex: SchoolLessonIndex;
  readonly classroom: 'classroomA' | 'classroomB';
  readonly startsAtMs: number;
  readonly breakAtMs: number;
  readonly endsAtMs: number;
  readonly phase: 'before' | 'lesson' | 'break' | 'after';
};

export function schoolSlotAt(time: SchoolTime, lessonIndex: SchoolLessonIndex): SchoolSlot {
  const startsAtMs = Math.floor(time.totalMs / DAY_MS) * DAY_MS + SCHOOL_OPEN_MS + lessonIndex * 50 * MINUTE_MS;
  return {
    lessonIndex, classroom: lessonIndex % 2 === 0 ? 'classroomA' : 'classroomB', startsAtMs,
    breakAtMs: startsAtMs + 40 * MINUTE_MS, endsAtMs: startsAtMs + 50 * MINUTE_MS,
    phase: time.totalMs < startsAtMs ? 'before' : time.totalMs < startsAtMs + 40 * MINUTE_MS ? 'lesson' : time.totalMs < startsAtMs + 50 * MINUTE_MS ? 'break' : 'after',
  };
}

export type SchoolDay = {
  readonly day: number;
  readonly checkpoint: SchoolTime;
} & (
  | { readonly phase: 'travelling' }
  | { readonly phase: 'attending'; readonly arrival: 'onTime' | 'late'; readonly completed: 0 | 1 | 2 | 3 | 4 }
  | { readonly phase: 'complete'; readonly arrival: 'onTime' | 'late'; readonly completed: 5 }
);

export const SCHOOL_ROOM = 'school98';

export const SCHOOL_PLACE: { readonly id: string; readonly type: string; readonly access: string } = {
  id: SCHOOL_ROOM,
  type: 'school',
  access: 'public',
};

const DAY_MS = 1_440 * MINUTE_MS;
export const SCHOOL_OPEN_MS = (14 * 60 + 20) * MINUTE_MS;

export function readSchoolTime(clock: SchoolClock): SchoolTime {
  if (clock.worldTime !== undefined) return clock.worldTime();
  const totalMs = clock.totalMs();
  return { totalMs, elapsedMs: totalMs - 8 * 60 * MINUTE_MS, mode: 'solo' };
}

export function schoolDayAt(time: SchoolTime, previous?: SchoolDay): SchoolDay {
  const day = Math.floor(time.totalMs / DAY_MS);
  if (previous === undefined || Math.floor((time.totalMs - (time.elapsedMs - previous.checkpoint.elapsedMs)) / DAY_MS) !== day) {
    return { day, checkpoint: time, phase: 'travelling' };
  }
  return { ...previous, day, checkpoint: time };
}

export function arriveAtSchool(day: SchoolDay, time: SchoolTime): SchoolDay {
  const current = schoolDayAt(time, day);
  return current.phase === 'travelling'
    ? { ...current, phase: 'attending', arrival: time.totalMs % DAY_MS <= SCHOOL_OPEN_MS ? 'onTime' : 'late', completed: 0 }
    : current;
}

export function completeSchoolLesson(day: SchoolDay, lessonIndex: 0 | 1 | 2 | 3 | 4): SchoolDay {
  if (day.phase !== 'attending' || day.completed !== lessonIndex) return day;
  switch (day.completed) {
    case 0: return { ...day, completed: 1 };
    case 1: return { ...day, completed: 2 };
    case 2: return { ...day, completed: 3 };
    case 3: return { ...day, completed: 4 };
    case 4: return { ...day, phase: 'complete', completed: 5 };
  }
}

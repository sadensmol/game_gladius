import { describe, expect, it } from 'vitest';

import { chooseBjjMove } from '../../bjj-training';
import { arriveAtSchool, completeSchoolLesson, readSchoolTime, SCHOOL_PLACE, schoolDayAt, type SchoolDay, type SchoolTime } from '../../school-day';
import { TEXTS } from '../../texts';

const OPEN: SchoolTime = { totalMs: 860_000, elapsedMs: 380_000, mode: 'solo' };
const TWO: SchoolDay = { day: 0, checkpoint: OPEN, phase: 'attending', arrival: 'onTime', completed: 2 };

describe('school day contract', () => {
  it('records first arrival at the exact deadline as on time', () => {
    expect(arriveAtSchool(schoolDayAt(OPEN), OPEN)).toEqual({ day: 0, checkpoint: OPEN, phase: 'attending', arrival: 'onTime', completed: 0 });
  });

  it('records one millisecond late and never replaces the first arrival', () => {
    const late: SchoolTime = { ...OPEN, totalMs: 860_001, elapsedMs: 380_001 };
    const arrived = arriveAtSchool(schoolDayAt(late), late);
    expect(arrived).toMatchObject({ phase: 'attending', arrival: 'late', completed: 0 });
    expect(arriveAtSchool(TWO, late)).toMatchObject({ phase: 'attending', arrival: 'onTime', completed: 2 });
  });

  it('credits five indexed lessons and finishes at five', () => {
    let day: SchoolDay = { day: 0, checkpoint: OPEN, phase: 'attending', arrival: 'late', completed: 0 };
    for (const index of [0, 1, 2, 3, 4] as const) day = completeSchoolLesson(day, index);
    expect(day).toEqual({ day: 0, checkpoint: OPEN, phase: 'complete', arrival: 'late', completed: 5 });
  });

  it('refuses stale and out of order lesson credits without losing earned lessons', () => {
    expect(completeSchoolLesson(TWO, 0)).toEqual(TWO);
    expect(completeSchoolLesson(TWO, 3)).toEqual(TWO);
    expect(completeSchoolLesson(completeSchoolLesson(TWO, 2), 2)).toMatchObject({ phase: 'attending', completed: 3 });
  });

  it('preserves credits when a source correction crosses midnight without elapsed time', () => {
    const corrected: SchoolTime = { totalMs: 2_300_000, elapsedMs: 380_000, mode: 'shared' };
    expect(schoolDayAt(corrected, TWO)).toEqual({ ...TWO, day: 1, checkpoint: corrected });
    const backwards: SchoolTime = { totalMs: 859_000, elapsedMs: 380_000, mode: 'shared' };
    expect(schoolDayAt(backwards, schoolDayAt(corrected, TWO))).toEqual({ ...TWO, checkpoint: backwards });
  });

  it('resets credits at natural midnight and retains the new checkpoint on equal reads', () => {
    const before: SchoolDay = { ...TWO, checkpoint: { totalMs: 1_439_999, elapsedMs: 959_999, mode: 'shared' } };
    const midnight: SchoolTime = { totalMs: 1_440_000, elapsedMs: 960_000, mode: 'shared' };
    const fresh = schoolDayAt(midnight, before);
    expect(fresh).toEqual({ day: 1, checkpoint: midnight, phase: 'travelling' });
    expect(schoolDayAt(midnight, fresh)).toEqual(fresh);
  });

  it('reads the current solo clock exactly once with Monday morning as elapsed origin', () => {
    let reads = 0;
    expect(readSchoolTime({ totalMs: () => { reads += 1; return 860_000; } })).toEqual(OPEN);
    expect(reads).toBe(1);
  });

  it('prefers authoritative snapshots even when the legacy calendar is stale', () => {
    const authoritative: SchoolTime = { totalMs: 861_000, elapsedMs: 380_000, mode: 'shared' };
    let legacyReads = 0;
    expect(readSchoolTime({ totalMs: () => { legacyReads += 1; return 859_000; }, worldTime: () => authoritative })).toEqual(authoritative);
    expect(legacyReads).toBe(0);
  });

  it('accepts the selected school sequence rather than the club default', () => {
    expect(chooseBjjMove({ phase: 'choosing', correctCount: 0, feedback: 'ready' }, 'bridge', ['bridge', 'hip-escape', 'technical-stand-up']))
      .toEqual({ phase: 'moving', move: 'bridge', elapsedMs: 0, correctCount: 1 });
  });

  it('rejects a club answer when the selected school sequence requires another move', () => {
    expect(chooseBjjMove({ phase: 'choosing', correctCount: 0, feedback: 'ready' }, 'frame', ['bridge', 'hip-escape', 'technical-stand-up']))
      .toEqual({ phase: 'moving', move: 'frame', elapsedMs: 0, correctCount: 0 });
  });

  it('exposes the stable public school descriptor without player fields', () => {
    expect(SCHOOL_PLACE).toEqual({ id: 'school98', type: 'school', access: 'public' });
  });

  it('supplies every school label in all four game languages', () => {
    const scripts = { ka: /[ა-ჰ]/u, ru: /[А-Яа-яЁё]/u, uk: /[А-Яа-яІіЇїЄєҐґ]/u, en: /[A-Za-z]/u };
    const leaves = (value: unknown): unknown[] => value !== null && typeof value === 'object'
      ? Object.values(value).flatMap(leaves) : [value];
    for (const language of ['ka', 'ru', 'uk', 'en'] as const) {
      for (const words of leaves(TEXTS[language].school)) {
        expect(typeof words).toBe('string');
        if (typeof words === 'string') expect(words).toMatch(scripts[language]);
      }
      expect(TEXTS[language].school.name).toContain('98');
    }
  });

  it('gives a textual early-start refusal with the precise opening time in every locale', () => {
    for (const language of ['ka', 'ru', 'uk', 'en'] as const) {
      expect(TEXTS[language].school.wait).toContain('14:20');
      expect(TEXTS[language].school.arriveBy).toContain('14:20');
    }
  });
});

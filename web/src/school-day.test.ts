import { describe, expect, it , vi } from 'vitest';
import { chooseBjjMove, type BjjSequence } from './bjj-training';
import { arriveAtSchool, completeSchoolLesson, readSchoolTime, SCHOOL_PLACE, schoolDayAt, type SchoolDay, type SchoolTime, schoolSlotAt } from './school-day';
import { TEXTS } from './texts';
import { advanceSchoolLesson, answerSchoolQuestion, chooseSchoolMove, continueSchoolLesson, schoolLessonAt, startSchoolLesson } from './school-lesson';
import { visitFixture } from './test-support/school-harness';

vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class { constructor(_config?: unknown) {} },
}));

describe('school-day', () => {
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
});

describe('lesson', () => {
const INDICES = [0, 1, 2, 3, 4] as const;
const STARTS = [860_000, 910_000, 960_000, 1_010_000, 1_060_000] as const;
const BREAKS = [900_000, 950_000, 1_000_000, 1_050_000, 1_100_000] as const;
const ENDS = [910_000, 960_000, 1_010_000, 1_060_000, 1_110_000] as const;
const ROOMS = ['classroomA', 'classroomB', 'classroomA', 'classroomB', 'classroomA'] as const;
const SEQUENCES: readonly BjjSequence[] = [
  ['frame', 'hip-escape', 'technical-stand-up'],
  ['bridge', 'hip-escape', 'technical-stand-up'],
  ['frame', 'bridge', 'hip-switch'],
  ['hip-switch', 'frame', 'hip-escape'],
  ['bridge', 'hip-switch', 'technical-stand-up'],
];
const ANSWERS: readonly BjjSequence[] = [
  ['frame', 'bridge', 'hip-switch'],
  ['frame', 'hip-escape', 'technical-stand-up'],
  ['bridge', 'hip-escape', 'frame'],
  ['technical-stand-up', 'frame', 'hip-switch'],
  ['hip-switch', 'technical-stand-up', 'bridge'],
];
const CORRECT = [0, 1, 0, 2, 1] as const;
const OPEN = { totalMs: 860_000, elapsedMs: 380_000, mode: 'shared' } as const;
const PUPIL = { gender: 'boy', name: 'Test pupil', age: 30, belt: 'white', floor: 3, kimono: 'black', pet: 'none' } as const;

describe('school timetable', () => {
  it('releases five alternating classrooms on the common calendar', () => {
    for (const mode of ['solo', 'shared'] as const) {
      for (const lessonIndex of INDICES) {
        const time = { totalMs: STARTS[lessonIndex], elapsedMs: 0, mode };
        expect(schoolSlotAt(time, lessonIndex)).toEqual({
          lessonIndex, classroom: ROOMS[lessonIndex], startsAtMs: STARTS[lessonIndex],
          breakAtMs: BREAKS[lessonIndex], endsAtMs: ENDS[lessonIndex], phase: 'lesson',
        });
        expect(time).toEqual({ totalMs: STARTS[lessonIndex], elapsedMs: 0, mode });
      }
    }
  });

  it('changes phase exactly at each boundary on later days and weekends', () => {
    for (const day of [0, 1, 5, 6, 7]) {
      for (const index of INDICES) {
        for (const [boundary, before, at] of [
          [STARTS[index], 'before', 'lesson'], [BREAKS[index], 'lesson', 'break'], [ENDS[index], 'break', 'after'],
        ] as const) {
          for (const offset of [-1, 0, 1]) {
            expect(schoolSlotAt({ ...OPEN, totalMs: day * 1_440_000 + boundary + offset }, index)).toEqual({
              lessonIndex: index, classroom: ROOMS[index], startsAtMs: day * 1_440_000 + STARTS[index],
              breakAtMs: day * 1_440_000 + BREAKS[index], endsAtMs: day * 1_440_000 + ENDS[index],
              phase: offset < 0 ? before : at,
            });
          }
        }
      }
    }
  });
});

describe('school questions and credit', () => {
  it('keeps five distinct BJJ questions paired with their original drills', () => {
    for (const index of INDICES) {
      expect(schoolLessonAt(index)).toEqual({
        lessonIndex: index, classroom: ROOMS[index], sequence: SEQUENCES[index], answers: ANSWERS[index], correctAnswer: CORRECT[index],
      });
      expect(startSchoolLesson(index)).toEqual({ phase: 'question', lessonIndex: index });
    }
  });

  it('gives each localized choice its own informative explanation instead of empty or duplicate feedback', () => {
    for (const language of ['ka', 'ru', 'uk', 'en'] as const) {
      for (const index of INDICES) {
        const activity = TEXTS[language].school.activities[index];
        expect(new Set(activity.answers.map((answer) => answer.trim())).size).toBe(3);
        expect(new Set(activity.feedback.map((feedback) => feedback.trim())).size).toBe(3);
        for (const feedback of activity.feedback) expect(feedback.trim().length).toBeGreaterThan(15);
        expect(activity.answers).toEqual(ANSWERS[index]?.map((move) => TEXTS[language].bjj.moves[move]));
      }
    }
    const explanations = [/forearm/i, /hips|hip/i, /hips|hip/i, /seated|sitting|side/i, /hand|foot/i];
    for (const index of INDICES) expect(TEXTS.en.school.activities[index].question).toMatch(explanations[index] ?? /BJJ/);
  });

  it('waits for explicit Continue after a correct question before demonstrating', () => {
    for (const index of INDICES) {
      const feedback = answerSchoolQuestion({ phase: 'question', lessonIndex: index }, CORRECT[index]);
      expect(feedback).toEqual({ phase: 'feedback', lessonIndex: index, answerIndex: CORRECT[index], correct: true });
      expect(advanceSchoolLesson(feedback, 60_000)).toEqual(feedback);
      expect(continueSchoolLesson(feedback)).toEqual({ phase: 'drill', lessonIndex: index, practice: { phase: 'demonstrating', elapsedMs: 0 } });
    }
  });

  it('refuses a wrong answer with retry feedback and never starts its drill', () => {
    for (const index of INDICES) {
      for (const wrong of [0, 1, 2] as const) {
        if (wrong === CORRECT[index]) continue;
        const feedback = answerSchoolQuestion({ phase: 'question', lessonIndex: index }, wrong);
        expect(feedback).toEqual({ phase: 'feedback', lessonIndex: index, answerIndex: wrong, correct: false });
        expect(chooseSchoolMove(feedback, 'frame')).toEqual(feedback);
        expect(continueSchoolLesson(feedback)).toEqual({ phase: 'question', lessonIndex: index });
      }
    }
  });

  it('earns each lesson only after its correct question and final completed movement', () => {
    const registry = new Map<string, unknown>();
    const staleCompletions: { readonly press: () => void; readonly passTime: (ms: number) => void }[] = [];
    let fixture: ReturnType<typeof visitFixture> | undefined;
    let clock: ReturnType<typeof visitFixture>['clock'] | undefined;
    try {
      for (const index of INDICES) {
        const time = { ...OPEN, totalMs: STARTS[index], elapsedMs: STARTS[index] - 480_000 };
        if (clock !== undefined) clock.snapshot = time;
        fixture = visitFixture({ area: ROOMS[index], player: () => PUPIL }, registry, time);
        clock ??= fixture.clock;
        fixture.visit.begin();
        expect(fixture.visit.active).toBe(true);
        expect(fixture.visit.state, 'the live question must precede its drill').toEqual({ phase: 'idle' });
        expect(registry.get('school-day')).toMatchObject({ completed: index });

        const wrong = CORRECT[index] === 0 ? 1 : 0;
        fixture.click(TEXTS.en.bjj.moves[ANSWERS[index]![wrong]]);
        fixture.visit.passTime(60_000);
        expect(fixture.words()).toContain(TEXTS.en.school.activities[index].feedback[wrong]);
        expect(fixture.visit.state).toEqual({ phase: 'idle' });
        expect(registry.get('school-day')).toMatchObject({ completed: index });
        fixture.click(TEXTS.en.school.tryAgain);
        fixture.click(TEXTS.en.bjj.moves[ANSWERS[index]![CORRECT[index]]]);
        expect(fixture.visit.state).toEqual({ phase: 'idle' });
        expect(registry.get('school-day')).toMatchObject({ completed: index });
        fixture.click(TEXTS.en.school.continue);
        expect(fixture.visit.state).toEqual({ phase: 'demonstrating', elapsedMs: 0 });
        fixture.visit.passTime(5_399);
        expect(fixture.visit.state).toEqual({ phase: 'demonstrating', elapsedMs: 5_399 });
        expect(registry.get('school-day')).toMatchObject({ completed: index });
        fixture.visit.passTime(1);
        expect(fixture.visit.state).toEqual({ phase: 'choosing', correctCount: 0, feedback: 'ready' });

        for (const [step, move] of SEQUENCES[index]!.entries()) {
          const words = TEXTS.en.bjj.moves[move];
          const repeatedPress = fixture.captureQueuedPointerDown(words);
          fixture.click(words);
          expect(fixture.visit.state).toEqual({ phase: 'moving', move, elapsedMs: 0, correctCount: step + 1 });
          expect(registry.get('school-day')).toMatchObject({ completed: index });
          fixture.visit.passTime(1_499);
          expect(fixture.visit.state).toEqual({ phase: 'moving', move, elapsedMs: 1_499, correctCount: step + 1 });
          expect(registry.get('school-day')).toMatchObject({ completed: index });
          fixture.visit.passTime(1);
          expect(registry.get('school-day')).toMatchObject({ completed: index + (step === 2 ? 1 : 0) });
          if (step === 2) staleCompletions.push({ press: repeatedPress, passTime: fixture.visit.passTime });
        }
        expect(fixture.visit.state).toEqual({ phase: 'complete' });
        expect(fixture.visit.active).toBe(false);
        expect(registry.get('school-day')).toMatchObject({ completed: index + 1 });
        const completed = staleCompletions[index]!;
        completed.press();
        completed.passTime(1_500);
        expect(registry.get('school-day')).toMatchObject({ completed: index + 1 });
        fixture.visit.destroy();
        fixture = undefined;
      }
      expect(registry.get('school-day')).toMatchObject({ phase: 'complete', completed: 5 });
      for (const completed of staleCompletions) {
        completed.press();
        completed.passTime(1_500);
        expect(registry.get('school-day')).toMatchObject({ phase: 'complete', completed: 5 });
      }
    } finally { fixture?.visit.destroy(); }
  });

  it('refuses queued answers and moves without replacing the in-flight attempt', () => {
    const fixture = visitFixture({ area: 'classroomA', player: () => PUPIL });
    try {
      fixture.visit.begin();
      expect(fixture.visit.active).toBe(true);
      expect(fixture.visit.state, 'the live question must precede its drill').toEqual({ phase: 'idle' });
      const repeatedQuestion = fixture.captureQueuedPointerDown('Frame');
      fixture.click('Frame');
      const repeatedContinue = fixture.captureQueuedPointerDown(TEXTS.en.school.continue);
      fixture.click(TEXTS.en.school.continue);
      fixture.visit.passTime(5_400);
      const queuedMove = fixture.captureQueuedPointerDown('Hip escape');
      fixture.click('Frame');
      fixture.visit.passTime(400);
      const moving = { phase: 'moving', move: 'frame', elapsedMs: 400, correctCount: 1 } as const;
      expect(fixture.visit.state).toEqual(moving);
      for (let tap = 0; tap < 8; tap += 1) {
        queuedMove();
        repeatedQuestion();
        repeatedContinue();
        expect(fixture.visit.state).toEqual(moving);
        expect(fixture.registry.get('school-day')).toMatchObject({ completed: 0 });
      }
      fixture.visit.passTime(1_100);
      expect(fixture.visit.state).toEqual({ phase: 'choosing', correctCount: 1, feedback: 'ready' });
      fixture.visit.passTime(5_000);
      expect(fixture.visit.state).toEqual({ phase: 'choosing', correctCount: 1, feedback: 'ready' });
      fixture.click('Hip escape');
      fixture.visit.passTime(1_500);
      expect(fixture.visit.state).toEqual({ phase: 'choosing', correctCount: 2, feedback: 'ready' });
      fixture.click('Bridge');
      fixture.visit.passTime(1_500);
      expect(fixture.visit.state).toEqual({ phase: 'choosing', correctCount: 0, feedback: 'retry' });
      expect(fixture.registry.get('school-day')).toMatchObject({ completed: 0 });
    } finally { fixture.visit.destroy(); }
  });
});
});

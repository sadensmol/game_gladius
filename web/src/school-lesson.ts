import type { BjjMove, BjjPractice, BjjSequence } from './bjj-training';
import type { SchoolLessonIndex, SchoolSlot } from './school-day';

export type SchoolAnswerIndex = 0 | 1 | 2;

export type SchoolLessonDefinition = {
  readonly lessonIndex: SchoolLessonIndex;
  readonly classroom: SchoolSlot['classroom'];
  readonly sequence: BjjSequence;
  readonly answers: readonly [BjjMove, BjjMove, BjjMove];
  readonly correctAnswer: SchoolAnswerIndex;
};

export type SchoolLessonStage =
  | { readonly phase: 'idle' }
  | { readonly phase: 'question'; readonly lessonIndex: SchoolLessonIndex }
  | { readonly phase: 'feedback'; readonly lessonIndex: SchoolLessonIndex; readonly answerIndex: SchoolAnswerIndex; readonly correct: boolean }
  | { readonly phase: 'drill'; readonly lessonIndex: SchoolLessonIndex; readonly practice: BjjPractice }
  | { readonly phase: 'complete'; readonly lessonIndex: SchoolLessonIndex };

const EMPTY_STAGE: SchoolLessonStage = { phase: 'idle' };

export function schoolLessonAt(_lessonIndex: SchoolLessonIndex): SchoolLessonDefinition {
  return {
    lessonIndex: 0,
    classroom: 'classroomA',
    sequence: ['frame', 'frame', 'frame'],
    answers: ['frame', 'frame', 'frame'],
    correctAnswer: 0,
  };
}

export function startSchoolLesson(_lessonIndex: SchoolLessonIndex): SchoolLessonStage {
  return EMPTY_STAGE;
}

export function answerSchoolQuestion(_stage: SchoolLessonStage, _answerIndex: SchoolAnswerIndex): SchoolLessonStage {
  return EMPTY_STAGE;
}

export function continueSchoolLesson(_stage: SchoolLessonStage): SchoolLessonStage {
  return EMPTY_STAGE;
}

export function chooseSchoolMove(_stage: SchoolLessonStage, _move: BjjMove): SchoolLessonStage {
  return EMPTY_STAGE;
}

export function advanceSchoolLesson(_stage: SchoolLessonStage, _deltaMs: number): SchoolLessonStage {
  return EMPTY_STAGE;
}

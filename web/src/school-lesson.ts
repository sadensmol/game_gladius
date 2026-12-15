import { advanceBjjPractice, chooseBjjMove, startBjjPractice, type BjjMove, type BjjPractice, type BjjSequence } from './bjj-training';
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

const LESSONS: readonly [SchoolLessonDefinition, SchoolLessonDefinition, SchoolLessonDefinition, SchoolLessonDefinition, SchoolLessonDefinition] = [
  { lessonIndex: 0, classroom: 'classroomA', sequence: ['frame', 'hip-escape', 'technical-stand-up'], answers: ['frame', 'bridge', 'hip-switch'], correctAnswer: 0 },
  { lessonIndex: 1, classroom: 'classroomB', sequence: ['bridge', 'hip-escape', 'technical-stand-up'], answers: ['frame', 'hip-escape', 'technical-stand-up'], correctAnswer: 1 },
  { lessonIndex: 2, classroom: 'classroomA', sequence: ['frame', 'bridge', 'hip-switch'], answers: ['bridge', 'hip-escape', 'frame'], correctAnswer: 0 },
  { lessonIndex: 3, classroom: 'classroomB', sequence: ['hip-switch', 'frame', 'hip-escape'], answers: ['technical-stand-up', 'frame', 'hip-switch'], correctAnswer: 2 },
  { lessonIndex: 4, classroom: 'classroomA', sequence: ['bridge', 'hip-switch', 'technical-stand-up'], answers: ['hip-switch', 'technical-stand-up', 'bridge'], correctAnswer: 1 },
];

export function schoolLessonAt(lessonIndex: SchoolLessonIndex): SchoolLessonDefinition {
  return LESSONS[lessonIndex];
}

export function startSchoolLesson(lessonIndex: SchoolLessonIndex): SchoolLessonStage {
  return { phase: 'question', lessonIndex };
}

export function answerSchoolQuestion(stage: SchoolLessonStage, answerIndex: SchoolAnswerIndex): SchoolLessonStage {
  return stage.phase === 'question'
    ? { phase: 'feedback', lessonIndex: stage.lessonIndex, answerIndex, correct: schoolLessonAt(stage.lessonIndex).correctAnswer === answerIndex }
    : stage;
}

export function continueSchoolLesson(stage: SchoolLessonStage): SchoolLessonStage {
  return stage.phase !== 'feedback' ? stage : stage.correct
    ? { phase: 'drill', lessonIndex: stage.lessonIndex, practice: startBjjPractice() }
    : startSchoolLesson(stage.lessonIndex);
}

export function chooseSchoolMove(stage: SchoolLessonStage, move: BjjMove): SchoolLessonStage {
  return stage.phase === 'drill'
    ? { ...stage, practice: chooseBjjMove(stage.practice, move, schoolLessonAt(stage.lessonIndex).sequence) }
    : stage;
}

export function advanceSchoolLesson(stage: SchoolLessonStage, deltaMs: number): SchoolLessonStage {
  if (stage.phase !== 'drill' || !Number.isFinite(deltaMs) || deltaMs <= 0) return stage;
  const practice = advanceBjjPractice(stage.practice, deltaMs);
  return practice.phase === 'complete' ? { phase: 'complete', lessonIndex: stage.lessonIndex } : { ...stage, practice };
}

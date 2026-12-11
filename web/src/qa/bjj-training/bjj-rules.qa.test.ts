import { describe, expect, it } from 'vitest';

import { advanceBjjPractice, BJJ_CHOICES, BJJ_SEQUENCE, type BjjMove, type BjjPractice, chooseBjjMove, startBjjPractice } from '../../bjj-training';

describe('BJJ practice rules', () => {
  it('defines five distinct solo moves and the three-move lesson', () => {
    expect(BJJ_CHOICES).toEqual(['frame', 'hip-escape', 'technical-stand-up', 'bridge', 'hip-switch']);
    expect(new Set(BJJ_CHOICES).size).toBe(5);
    expect(BJJ_SEQUENCE).toEqual(['frame', 'hip-escape', 'technical-stand-up']);
  });

  it('starts a demonstration and accepts answers only after three full slots', () => {
    let practice = startBjjPractice();
    expect(practice).toEqual({ phase: 'demonstrating', elapsedMs: 0 });
    practice = advanceBjjPractice(practice, 1_800);
    expect(practice).toEqual({ phase: 'demonstrating', elapsedMs: 1_800 });
    practice = advanceBjjPractice(practice, 1_800);
    expect(practice).toEqual({ phase: 'demonstrating', elapsedMs: 3_600 });
    practice = advanceBjjPractice(practice, 1_799);
    expect(practice).toEqual({ phase: 'demonstrating', elapsedMs: 5_399 });
    expect(advanceBjjPractice(practice, 1)).toEqual({ phase: 'choosing', correctCount: 0, feedback: 'ready' });
  });

  it('clamps negative demonstration time and handles a long frame without answers', () => {
    expect(advanceBjjPractice({ phase: 'demonstrating', elapsedMs: 1_800 }, -500)).toEqual({ phase: 'demonstrating', elapsedMs: 1_800 });
    expect(advanceBjjPractice({ phase: 'demonstrating', elapsedMs: 0 }, 60_000)).toEqual({ phase: 'choosing', correctCount: 0, feedback: 'ready' });
  });

  it('completes only after the three ordered player movements finish', () => {
    let practice: BjjPractice = { phase: 'choosing', correctCount: 0, feedback: 'ready' };
    const answers = ['frame', 'hip-escape', 'technical-stand-up'] as const;
    for (const [index, move] of answers.entries()) {
      practice = chooseBjjMove(practice, move);
      expect(practice).toEqual({ phase: 'moving', move, elapsedMs: 0, correctCount: index + 1 });
      practice = advanceBjjPractice(practice, 1_499);
      expect(practice).toEqual({ phase: 'moving', move, elapsedMs: 1_499, correctCount: index + 1 });
      practice = advanceBjjPractice(practice, 1);
      expect(practice).toEqual(index === 2 ? { phase: 'complete' } : { phase: 'choosing', correctCount: index + 1, feedback: 'ready' });
    }
  });

  it('resets a partial answer after a wrong-order move or either distractor', () => {
    const wrongMoves: readonly BjjMove[] = ['frame', 'technical-stand-up', 'bridge', 'hip-switch'];
    for (const move of wrongMoves) {
      let practice = chooseBjjMove({ phase: 'choosing', correctCount: 1, feedback: 'ready' }, move);
      expect(practice, move).toEqual({ phase: 'moving', move, elapsedMs: 0, correctCount: 0 });
      practice = advanceBjjPractice(practice, 1_500);
      expect(practice, move).toEqual({ phase: 'choosing', correctCount: 0, feedback: 'retry' });
      expect(chooseBjjMove(practice, 'frame'), move).toEqual({ phase: 'moving', move: 'frame', elapsedMs: 0, correctCount: 1 });
    }
  });

  it('gives retry feedback even when the first answer is wrong', () => {
    const practice = chooseBjjMove({ phase: 'choosing', correctCount: 0, feedback: 'ready' }, 'hip-escape');
    expect(practice).toEqual({ phase: 'moving', move: 'hip-escape', elapsedMs: 0, correctCount: 0 });
    expect(advanceBjjPractice(practice, 1_500)).toEqual({ phase: 'choosing', correctCount: 0, feedback: 'retry' });
  });

  it('refuses answers throughout the demonstration without changing its position', () => {
    const practice: BjjPractice = { phase: 'demonstrating', elapsedMs: 5_399 };
    for (const move of ['frame', 'hip-escape', 'technical-stand-up', 'bridge', 'hip-switch'] as const) {
      expect(chooseBjjMove(practice, move)).toEqual({ phase: 'demonstrating', elapsedMs: 5_399 });
    }
    expect(advanceBjjPractice(practice, 1)).toEqual({ phase: 'choosing', correctCount: 0, feedback: 'ready' });
  });

  it('refuses rapid answers while a player movement is unfinished', () => {
    let practice: BjjPractice = { phase: 'moving', move: 'frame', elapsedMs: 700, correctCount: 1 };
    for (const move of ['hip-escape', 'technical-stand-up', 'bridge'] as const) {
      practice = chooseBjjMove(practice, move);
      expect(practice).toEqual({ phase: 'moving', move: 'frame', elapsedMs: 700, correctCount: 1 });
    }
    expect(advanceBjjPractice(practice, 800)).toEqual({ phase: 'choosing', correctCount: 1, feedback: 'ready' });
  });

  it('starts the same demonstration from zero after a partial attempt', () => {
    const attempt = advanceBjjPractice(chooseBjjMove({ phase: 'choosing', correctCount: 0, feedback: 'ready' }, 'frame'), 1_500);
    expect(attempt).toEqual({ phase: 'choosing', correctCount: 1, feedback: 'ready' });
    const replay = startBjjPractice();
    expect(replay).toEqual({ phase: 'demonstrating', elapsedMs: 0 });
    expect(BJJ_SEQUENCE).toEqual(['frame', 'hip-escape', 'technical-stand-up']);
    expect(advanceBjjPractice(replay, 5_400)).toEqual({ phase: 'choosing', correctCount: 0, feedback: 'ready' });
  });

  it('restarts from zero when replay interrupts an incorrect movement', () => {
    const attempt = chooseBjjMove({ phase: 'choosing', correctCount: 2, feedback: 'ready' }, 'bridge');
    expect(attempt).toEqual({ phase: 'moving', move: 'bridge', elapsedMs: 0, correctCount: 0 });
    const replay = startBjjPractice();
    expect(replay).toEqual({ phase: 'demonstrating', elapsedMs: 0 });
    expect(chooseBjjMove(replay, 'frame')).toEqual({ phase: 'demonstrating', elapsedMs: 0 });
    expect(advanceBjjPractice(replay, 5_400)).toEqual({ phase: 'choosing', correctCount: 0, feedback: 'ready' });
  });
});

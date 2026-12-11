export type BjjMove = 'frame' | 'hip-escape' | 'technical-stand-up' | 'bridge' | 'hip-switch';

export type BjjSequence = readonly [BjjMove, BjjMove, BjjMove];

export type BjjPractice =
  | { readonly phase: 'idle' }
  | { readonly phase: 'demonstrating'; readonly elapsedMs: number }
  | { readonly phase: 'choosing'; readonly correctCount: 0 | 1 | 2; readonly feedback: 'ready' | 'retry' }
  | { readonly phase: 'moving'; readonly move: BjjMove; readonly elapsedMs: number; readonly correctCount: 0 | 1 | 2 | 3 }
  | { readonly phase: 'complete' };

export const BJJ_CHOICES: readonly BjjMove[] = ['frame', 'hip-escape', 'technical-stand-up', 'bridge', 'hip-switch'];

export const BJJ_SEQUENCE: BjjSequence = ['frame', 'hip-escape', 'technical-stand-up'];

export function startBjjPractice(): BjjPractice {
  return { phase: 'demonstrating', elapsedMs: 0 };
}

export function advanceBjjPractice(practice: BjjPractice, deltaMs: number): BjjPractice {
  switch (practice.phase) {
    case 'demonstrating': {
      const elapsedMs = practice.elapsedMs + Math.max(0, deltaMs);
      return elapsedMs < 5_400 ? { ...practice, elapsedMs } : { phase: 'choosing', correctCount: 0, feedback: 'ready' };
    }
    case 'moving': {
      const elapsedMs = practice.elapsedMs + Math.max(0, deltaMs);
      if (elapsedMs < 1_500) {
        return { ...practice, elapsedMs };
      }
      return practice.correctCount === 3
        ? { phase: 'complete' }
        : { phase: 'choosing', correctCount: practice.correctCount, feedback: practice.correctCount === 0 ? 'retry' : 'ready' };
    }
    case 'idle':
    case 'choosing':
    case 'complete':
      return practice;
  }
}

export function chooseBjjMove(practice: BjjPractice, move: BjjMove, sequence: BjjSequence = BJJ_SEQUENCE): BjjPractice {
  if (practice.phase !== 'choosing') {
    return practice;
  }
  return {
    phase: 'moving',
    move,
    elapsedMs: 0,
    correctCount: move === sequence[practice.correctCount] ? (practice.correctCount === 0 ? 1 : practice.correctCount === 1 ? 2 : 3) : 0,
  };
}

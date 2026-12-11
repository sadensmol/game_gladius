export type BjjMove = 'frame' | 'hip-escape' | 'technical-stand-up' | 'bridge' | 'hip-switch';

export type BjjPractice =
  | { readonly phase: 'idle' }
  | { readonly phase: 'demonstrating'; readonly elapsedMs: number }
  | { readonly phase: 'choosing'; readonly correctCount: 0 | 1 | 2; readonly feedback: 'ready' | 'retry' }
  | { readonly phase: 'moving'; readonly move: BjjMove; readonly elapsedMs: number; readonly correctCount: 0 | 1 | 2 | 3 }
  | { readonly phase: 'complete' };

export const BJJ_CHOICES: readonly BjjMove[] = [];

export const BJJ_SEQUENCE: readonly BjjMove[] = [];

export function startBjjPractice(): BjjPractice {
  return { phase: 'idle' };
}

export function advanceBjjPractice(practice: BjjPractice, deltaMs: number): BjjPractice {
  return { phase: 'idle' };
}

export function chooseBjjMove(practice: BjjPractice, move: BjjMove): BjjPractice {
  return { phase: 'idle' };
}

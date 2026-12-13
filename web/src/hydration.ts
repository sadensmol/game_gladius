export type TrainingHydration =
  | { readonly phase: 'training'; readonly elapsedMs: number; readonly sips: 0 | 1 | 2 | 3 }
  | { readonly phase: 'recovering'; readonly remainingMs: number; readonly sips: 0 | 1 | 2 | 3 };

export type HydrationAdvance = {
  readonly state: TrainingHydration;
  readonly missedMs: number;
  readonly becameUnwell: boolean;
};

export function newTrainingHydration(): TrainingHydration {
  return { phase: 'training', elapsedMs: 0, sips: 0 };
}

export function advanceTrainingHydration(state: TrainingHydration, _elapsedGameMs: number): HydrationAdvance {
  return { state, missedMs: 0, becameUnwell: false };
}

export function recordTrainingSip(state: TrainingHydration): TrainingHydration {
  return state;
}

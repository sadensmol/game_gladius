import { MINUTE_MS } from './game-clock';

export const HYDRATION_INTERVAL_MS = 12 * MINUTE_MS;
export const HYDRATION_RECOVERY_MS = 3 * MINUTE_MS;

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

export function advanceTrainingHydration(state: TrainingHydration, elapsedGameMs: number): HydrationAdvance {
  if (!Number.isFinite(elapsedGameMs) || elapsedGameMs <= 0) return { state, missedMs: 0, becameUnwell: false };
  let remaining = elapsedGameMs;
  let current = state;
  let missedMs = 0;
  let becameUnwell = false;
  while (remaining > 0) {
    if (current.phase === 'recovering') {
      const missed = Math.min(remaining, current.remainingMs);
      missedMs += missed;
      remaining -= missed;
      current = missed < current.remainingMs
        ? { ...current, remainingMs: current.remainingMs - missed }
        : { phase: 'training', elapsedMs: 0, sips: current.sips };
    } else {
      if (current.elapsedMs === 0 && current.sips === 0 && remaining >= HYDRATION_INTERVAL_MS + HYDRATION_RECOVERY_MS) {
        const cycles = Math.floor(remaining / (HYDRATION_INTERVAL_MS + HYDRATION_RECOVERY_MS));
        missedMs += cycles * HYDRATION_RECOVERY_MS;
        remaining %= HYDRATION_INTERVAL_MS + HYDRATION_RECOVERY_MS;
        becameUnwell = true;
        continue;
      }
      const trained = Math.min(remaining, HYDRATION_INTERVAL_MS - current.elapsedMs);
      remaining -= trained;
      if (current.elapsedMs + trained < HYDRATION_INTERVAL_MS) {
        current = { ...current, elapsedMs: current.elapsedMs + trained };
      } else if (current.sips === 3) {
        current = newTrainingHydration();
      } else {
        current = { phase: 'recovering', remainingMs: HYDRATION_RECOVERY_MS, sips: 0 };
        becameUnwell = true;
      }
    }
  }
  return { state: current, missedMs, becameUnwell };
}

export function recordTrainingSip(state: TrainingHydration): TrainingHydration {
  return { ...state, sips: state.sips === 0 ? 1 : state.sips === 1 ? 2 : 3 };
}

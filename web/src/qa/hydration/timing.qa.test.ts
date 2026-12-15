import { describe, expect, it } from 'vitest';

import { advanceTrainingHydration, newTrainingHydration, recordTrainingSip, type TrainingHydration } from '../../hydration';

describe('eligible training hydration', () => {
  it('credits three actual sips and starts the next interval with no prepaid water', () => {
    const state = recordTrainingSip(recordTrainingSip(recordTrainingSip(newTrainingHydration())));
    expect(state).toEqual({ phase: 'training', elapsedMs: 0, sips: 3 });
    expect(advanceTrainingHydration(state, 12000)).toEqual({ state: { phase: 'training', elapsedMs: 0, sips: 0 }, missedMs: 0, becameUnwell: false });
  });

  it('caps excess drinks so they cannot pay for a later interval', () => {
    let state = newTrainingHydration();
    for (let sip = 0; sip < 6; sip += 1) state = recordTrainingSip(state);
    expect(advanceTrainingHydration(state, 24000)).toEqual({ state: { phase: 'recovering', remainingMs: 3000, sips: 0 }, missedMs: 0, becameUnwell: true });
  });

  it('becomes unwell exactly at twelve eligible minutes without any water', () => {
    expect(advanceTrainingHydration({ phase: 'training', elapsedMs: 11999, sips: 0 }, 1)).toEqual({
      state: { phase: 'recovering', remainingMs: 3000, sips: 0 }, missedMs: 0, becameUnwell: true,
    });
  });

  it('rejects two sips at the deadline and assigns a late sip to recovery', () => {
    const due = advanceTrainingHydration({ phase: 'training', elapsedMs: 11999.5, sips: 2 }, 0.5);
    expect(due).toEqual({ state: { phase: 'recovering', remainingMs: 3000, sips: 0 }, missedMs: 0, becameUnwell: true });
    expect(recordTrainingSip(due.state)).toEqual({ phase: 'recovering', remainingMs: 3000, sips: 1 });
  });

  it('misses three minutes then resumes with recovery drinks but no early release', () => {
    const resting: TrainingHydration = { phase: 'recovering', remainingMs: 3000, sips: 0 };
    const drank = recordTrainingSip(resting);
    expect(drank).toEqual({ phase: 'recovering', remainingMs: 3000, sips: 1 });
    const almost = advanceTrainingHydration(drank, 2999);
    expect(almost).toEqual({ state: { phase: 'recovering', remainingMs: 1, sips: 1 }, missedMs: 2999, becameUnwell: false });
    expect(advanceTrainingHydration(almost.state, 1)).toEqual({ state: { phase: 'training', elapsedMs: 0, sips: 1 }, missedMs: 1, becameUnwell: false });
  });

  it('accounts for recovery overlap and subsequent intervals in a large duration', () => {
    expect(advanceTrainingHydration(newTrainingHydration(), 31000)).toEqual({
      state: { phase: 'training', elapsedMs: 1000, sips: 0 }, missedMs: 6000, becameUnwell: true,
    });
  });
});

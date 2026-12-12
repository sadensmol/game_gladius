import { describe, expect, it } from 'vitest';

import { TEXTS } from '../texts';
import { type MetroArrival, metroSign, trainInSight } from './metro-rooms';

const MORNING_MS = 480_000;
const ARRIVAL: MetroArrival = { train: 'firstTrain', boardedAt: 'varketili', rideMs: 3_000 };

describe('a train handed from its carriage to the platform', () => {
  it('keeps the actual open train available instead of the platform departure animation', () => {
    expect(trainInSight('samgori', MORNING_MS + 3_000, ARRIVAL)).toEqual({ train: 'firstTrain', state: 'standing', share: 0 });
  });

  it('shows the actual arrival time and direction', () => {
    expect(metroSign('samgori', { rideMs: 0, dayMs: MORNING_MS + 4_500, arrival: { ...ARRIVAL, rideMs: 4_500 } }, TEXTS.en))
      .toBe('Samgori · Station Square 8:03');
  });

  it('stops holding that train when its existing door window closes', () => {
    expect(trainInSight('samgori', MORNING_MS + 5_000, { ...ARRIVAL, rideMs: 5_000 }))
      .toEqual({ train: 'firstTrainBack', state: 'standing', share: 0 });
  });

  it('does not show the same train again when it reaches a different station', () => {
    expect(trainInSight('samgori', MORNING_MS + 6_000, { ...ARRIVAL, rideMs: 6_000 }))
      .toEqual({ train: 'firstTrainBack', state: 'standing', share: 1 / 3 });
    expect(metroSign('samgori', { rideMs: 0, dayMs: MORNING_MS + 6_000, arrival: { ...ARRIVAL, rideMs: 6_000 } }, TEXTS.en))
      .toBe('Samgori · Varketili 8:05');
  });

  it('keeps the previous day arrival time valid after midnight', () => {
    expect(metroSign('samgori', { rideMs: 0, dayMs: 500, arrival: { ...ARRIVAL, rideMs: 4_500 } }, TEXTS.en))
      .toBe('Samgori · Station Square 23:59');
  });
});

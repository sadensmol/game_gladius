import { describe, expect, it } from 'vitest';
import { GameClock } from './game-clock';
import { nextTrainTime, trainAt, trainRide, trainStations } from './metro';
import { TEXTS } from './texts';
import { type MetroArrival, metroSign, trainInSight } from './scenes/metro-rooms';

describe('metro', () => {
// a minute of the game clock
const MINUTE_MS = 1_000;
const HOUR_MS = 60 * MINUTE_MS;
const MORNING_MS = 8 * HOUR_MS;
const DAY_MS = 24 * HOUR_MS;
const STOP_MS = 3 * MINUTE_MS;
// real milliseconds in one millisecond of the game clock
const EVERYDAY_SLOWNESS = 3;

const FIRST_STATIONS = [
  'varketili',
  'samgori',
  'isani',
  'aragveli300',
  'avlabari',
  'libertySquare',
  'rustaveli',
  'marjanishvili',
  'stationSquare',
] as const;
const SECOND_STATIONS = ['stationSquare', 'tsereteli', 'technicalUniversity'] as const;

function at(hour: number, minute: number): number {
  return hour * HOUR_MS + minute * MINUTE_MS;
}

function expectRide(train: 'firstTrain' | 'secondTrain', stations: readonly string[]): void {
  const last = stations.at(-1);
  stations.slice(0, -1).forEach((station, index) => {
    const onTheWay = { station, next: stations[index + 1], arrived: false };
    expect(trainRide(index * STOP_MS, train), `${train} at ${station}`).toEqual(onTheWay);
    expect(trainRide((index + 1) * STOP_MS - 1, train), `${train} just before ${stations[index + 1]}`).toEqual(onTheWay);
  });
  const rideMs = (stations.length - 1) * STOP_MS;
  for (const ms of [rideMs, rideMs + HOUR_MS]) {
    expect(trainRide(ms, train), `${train} after ${ms} ms`).toEqual({ station: last, next: undefined, arrived: true });
  }
}

describe('the timetable', () => {
  it('has a train that comes at each full ten minutes, stands four minutes and leaves (TECH-126 AC5)', () => {
    for (const [hour, minute] of [
      [8, 0],
      [8, 10],
      [15, 50],
    ] as const) {
      const start = at(hour, minute);
      const states = [0, 2, 3.9, 4.5, 6, 8.9, 9.5].map((minutes) => trainAt(start + minutes * MINUTE_MS).state);

      expect(states, `the train of ${hour}:${minute}`).toEqual(['standing', 'standing', 'standing', 'leaving', 'away', 'away', 'arriving']);
    }
    expect(trainAt(at(8, 9.25)).share, 'a quarter of the way in').toBeCloseTo(0.25, 5);
    expect(trainAt(at(8, 4.75)).share, 'three quarters of the way out').toBeCloseTo(0.75, 5);
  });

  it('goes on over midnight (TECH-126 AC5)', () => {
    const states = [at(23, 54.5), at(23, 59.5), DAY_MS - 1, 0, at(0, 4.5)].map((dayMs) => trainAt(dayMs).state);

    expect(states).toEqual(['leaving', 'arriving', 'arriving', 'standing', 'leaving']);
  });

  it('names the time of the next train, or of the one that stands (TECH-126 AC4)', () => {
    const times = [at(8, 0), at(8, 3.9), at(8, 4), at(8, 9.9), at(8, 54)].map(nextTrainTime);

    expect(times).toEqual([
      { hour: 8, minute: 0 },
      { hour: 8, minute: 0 },
      { hour: 8, minute: 10 },
      { hour: 8, minute: 10 },
      { hour: 9, minute: 0 },
    ]);
  });

  it('names the first train of the next day after the last one of this day (TECH-126 AC4)', () => {
    const times = [at(23, 53), at(23, 54), DAY_MS - 1, 0, at(0, 5)].map(nextTrainTime);

    expect(times).toEqual([
      { hour: 23, minute: 50 },
      { hour: 0, minute: 0 },
      { hour: 0, minute: 0 },
      { hour: 0, minute: 0 },
      { hour: 0, minute: 10 },
    ]);
  });

  it('reads the game clock finer than a minute, from midnight of each day (TECH-126 AC5)', () => {
    const clock = new GameClock();
    expect(clock.dayMs(), 'at the start of the game').toBe(MORNING_MS);

    clock.run(EVERYDAY_SLOWNESS * 250);
    expect(clock.dayMs(), 'after a quarter of a minute').toBeCloseTo(MORNING_MS + 250, 3);

    clock.run(EVERYDAY_SLOWNESS * 16 * HOUR_MS);
    expect(clock.dayMs(), 'after midnight').toBeCloseTo(250, 3);
  });
});

describe('a ride', () => {
  it('of the first train goes 8 stops from Varketili to Station Square, three minutes each (TECH-126 AC7)', () => {
    expect(trainStations('firstTrain')).toEqual(FIRST_STATIONS);
    expectRide('firstTrain', FIRST_STATIONS);
  });

  it('of the second train goes 2 stops from Station Square to Technical University (TECH-126 AC10)', () => {
    expect(trainStations('secondTrain')).toEqual(SECOND_STATIONS);
    expectRide('secondTrain', SECOND_STATIONS);
  });
});
});

describe('metro-arrival', () => {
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
});

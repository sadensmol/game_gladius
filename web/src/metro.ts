import { type ClockTime, clockTime, MINUTE_MS } from './game-clock';

export type Station =
  | 'varketili'
  | 'samgori'
  | 'isani'
  | 'aragveli300'
  | 'avlabari'
  | 'libertySquare'
  | 'rustaveli'
  | 'marjanishvili'
  | 'stationSquare'
  | 'tsereteli'
  | 'technicalUniversity';

export type TrainName = 'firstTrain' | 'secondTrain';

export type TrainRide = {
  // the station that the train is at or left last
  readonly station: Station;
  // the station that the train goes to; undefined at the last one
  readonly next: Station | undefined;
  readonly arrived: boolean;
};

export type TrainState = 'away' | 'arriving' | 'standing' | 'leaving';

export type TrainMoment = {
  readonly state: TrainState;
  // how much of the state is behind
  readonly share: number;
};

type Stations = readonly [Station, ...Station[]];

const STATIONS: Readonly<Record<TrainName, Stations>> = {
  firstTrain: ['varketili', 'samgori', 'isani', 'aragveli300', 'avlabari', 'libertySquare', 'rustaveli', 'marjanishvili', 'stationSquare'],
  secondTrain: ['stationSquare', 'tsereteli', 'technicalUniversity'],
};

const STOP_MS = 3 * MINUTE_MS;

const TRAIN_PERIOD_MS = 10 * MINUTE_MS;
// when each state ends, from the moment the train stops at the platform
const STATE_ENDS: readonly (readonly [TrainState, number])[] = [
  ['standing', 4 * MINUTE_MS],
  ['leaving', 5 * MINUTE_MS],
  ['away', 9 * MINUTE_MS],
  ['arriving', TRAIN_PERIOD_MS],
];

// from the first station to the last one
export function trainStations(train: TrainName): Stations {
  return STATIONS[train];
}

// in milliseconds of the game clock since the departure
export function trainRide(ms: number, train: TrainName): TrainRide {
  const stations = trainStations(train);
  const passed = Math.min(Math.floor(ms / STOP_MS), stations.length - 1);
  const next = stations[passed + 1];
  return { station: stations[passed] ?? stations[0], next, arrived: next === undefined };
}

// in milliseconds of the game clock since midnight
export function trainAt(dayMs: number): TrainMoment {
  const sinceTrain = dayMs % TRAIN_PERIOD_MS;
  let start = 0;
  for (const [state, end] of STATE_ENDS) {
    if (sinceTrain < end) {
      return { state, share: (sinceTrain - start) / (end - start) };
    }
    start = end;
  }
  return { state: 'away', share: 0 };
}

// while a train stands, the time when it came
export function nextTrainTime(dayMs: number): ClockTime {
  const lastTrainMs = dayMs - (dayMs % TRAIN_PERIOD_MS);
  return clockTime(trainAt(dayMs).state === 'standing' ? lastTrainMs : lastTrainMs + TRAIN_PERIOD_MS);
}

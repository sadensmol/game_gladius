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

// the stations that had no platform before the doors opened on the way
export const WAY_STATIONS = [
  'samgori',
  'isani',
  'aragveli300',
  'avlabari',
  'libertySquare',
  'rustaveli',
  'marjanishvili',
  'tsereteli',
] as const satisfies readonly Station[];

export type WayStation = (typeof WAY_STATIONS)[number];

// the stations with two streets of the city over them
export const CITY_STATIONS = ['varketili', ...WAY_STATIONS, 'stationSquare'] as const satisfies readonly Station[];

export type CityStation = (typeof CITY_STATIONS)[number];

export type TrainName = 'firstTrain' | 'secondTrain' | 'firstTrainBack' | 'secondTrainBack';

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

// of the trains that stop at one platform every ten minutes
export type Timetable = {
  // after each full ten minutes
  readonly stopsAtMs: number;
  readonly standsMs: number;
};

type Stations = readonly [Station, ...Station[]];

const STATIONS: Readonly<Record<TrainName, Stations>> = {
  firstTrain: ['varketili', 'samgori', 'isani', 'aragveli300', 'avlabari', 'libertySquare', 'rustaveli', 'marjanishvili', 'stationSquare'],
  secondTrain: ['stationSquare', 'tsereteli', 'technicalUniversity'],
  firstTrainBack: ['stationSquare', 'marjanishvili', 'rustaveli', 'libertySquare', 'avlabari', 'aragveli300', 'isani', 'samgori', 'varketili'],
  secondTrainBack: ['technicalUniversity', 'tsereteli', 'stationSquare'],
};

export const TRAIN_STOP_MS = 3 * MINUTE_MS;
// of these three minutes the train stands at the station
export const TRAIN_OPEN_MS = 2 * MINUTE_MS;

const TRAIN_PERIOD_MS = 10 * MINUTE_MS;
export const FULL_TENS: Timetable = { stopsAtMs: 0, standsMs: 4 * MINUTE_MS };

// from the first station to the last one
export function trainStations(train: TrainName): Stations {
  return STATIONS[train];
}

// in milliseconds of the game clock since the departure from the station where the player boards: the first one of the train, if not given
export function trainRide(ms: number, train: TrainName, boardedAt?: Station): TrainRide {
  const stations = trainStations(train);
  const first = boardedAt === undefined ? 0 : Math.max(stations.indexOf(boardedAt), 0);
  const passed = Math.min(first + Math.floor(ms / TRAIN_STOP_MS), stations.length - 1);
  const next = stations[passed + 1];
  return { station: stations[passed] ?? stations[0], next, arrived: next === undefined };
}

// not at the station where the player boards
export function isTrainOpen(ms: number, train: TrainName, boardedAt?: Station): boolean {
  return trainRide(ms, train, boardedAt).arrived || (ms >= TRAIN_STOP_MS && ms % TRAIN_STOP_MS < TRAIN_OPEN_MS);
}

function sinceStop({ stopsAtMs }: Timetable, dayMs: number): number {
  return (dayMs - stopsAtMs + TRAIN_PERIOD_MS) % TRAIN_PERIOD_MS;
}

// each dayMs is in milliseconds of the game clock since midnight
export function trainMoment(timetable: Timetable, dayMs: number): TrainMoment {
  const sinceTrain = sinceStop(timetable, dayMs);
  // when each state ends, from the moment the train stops
  const ends: readonly (readonly [TrainState, number])[] = [
    ['standing', timetable.standsMs],
    ['leaving', timetable.standsMs + MINUTE_MS],
    ['away', TRAIN_PERIOD_MS - MINUTE_MS],
    ['arriving', TRAIN_PERIOD_MS],
  ];
  let start = 0;
  for (const [state, end] of ends) {
    if (sinceTrain < end) {
      return { state, share: (sinceTrain - start) / (end - start) };
    }
    start = end;
  }
  return { state: 'away', share: 0 };
}

// while a train stands, the moment when it came
export function nextTrainMs(timetable: Timetable, dayMs: number): number {
  const sinceTrain = sinceStop(timetable, dayMs);
  return dayMs - sinceTrain + (sinceTrain < timetable.standsMs ? 0 : TRAIN_PERIOD_MS);
}

export function trainAt(dayMs: number): TrainMoment {
  return trainMoment(FULL_TENS, dayMs);
}

export function nextTrainTime(dayMs: number): ClockTime {
  return clockTime(nextTrainMs(FULL_TENS, dayMs));
}

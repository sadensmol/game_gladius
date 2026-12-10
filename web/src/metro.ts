import type { ClockTime } from './game-clock';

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

// from the first station to the last one
export function trainStations(_train: TrainName): readonly Station[] {
  return [];
}

// in real milliseconds since the departure
export function trainRide(_ms: number, _train: TrainName): TrainRide {
  return { station: 'varketili', next: undefined, arrived: false };
}

// in milliseconds of the game clock since midnight
export function trainAt(_dayMs: number): TrainMoment {
  return { state: 'away', share: 0 };
}

// while a train stands, the time when it came
export function nextTrainTime(_dayMs: number): ClockTime {
  return { hour: 0, minute: 0 };
}

import type { Box } from './room-geometry';

// the street, the platforms, the passage between the two lines and the trains
export type MetroRoomName =
  | 'street'
  | 'varketili'
  | 'firstTrain'
  | 'stationSquare'
  | 'passage'
  | 'stationSquare2'
  | 'secondTrain'
  | 'technicalUniversity';

// the doors of a train at a platform and in the train
export function trainDoorBox(_width: number, _height: number): Box {
  return { x: 0, y: 0, width: 0, height: 0 };
}

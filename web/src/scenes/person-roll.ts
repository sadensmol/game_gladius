import { AT_REST, type PersonPose, personGait, personPose } from '../person-motion';
import type { RestPlace } from './person-rest';

export type RollParams = {
  // whole turns, positive head first to the right
  readonly turns: number;
  // the side of the square frame of the person, its middle and the line of its soles, in window pixels
  readonly size: number;
  readonly middleX: number;
  readonly floorY: number;
};

export function rollPose(): PersonPose {
  return personPose(AT_REST, personGait('girl', 18));
}

export function rollPlace(_params: RollParams): RestPlace {
  return { x: 0, y: 0, angle: 0 };
}

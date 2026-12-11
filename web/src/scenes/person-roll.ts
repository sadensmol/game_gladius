import { mixLimbs, PERSON_FRAME, type PersonLimbs, type PersonPose, radians } from '../person-motion';
import { ROLLS } from '../warm-up';
import { SOLE_Y, turnedOutline } from './person-limbs';
import type { RestPlace } from './person-rest';

export type RollParams = {
  // whole turns, positive head first to the right
  readonly turns: number;
  // the side of the square frame of the person, its middle and its bottom, in window pixels
  readonly size: number;
  readonly middleX: number;
  readonly floorY: number;
};

// in the frame of the person: the roll turns around it
const MIDDLE = { x: 200, y: 175 };
// of a turn: from the feet into the tuck, and out of it
const TUCK_TURNS = 0.1;

const UPRIGHT: PersonLimbs = {
  arms: { left: { upper: 0, lower: 0 }, right: { upper: 0, lower: 0 } },
  legs: { left: { upper: 0, lower: 0 }, right: { upper: 0, lower: 0 } },
};
// the knees at the chest, and the arms around them
const TUCKED: PersonLimbs = {
  arms: { left: { upper: 60, lower: -5 }, right: { upper: 60, lower: -5 } },
  legs: { left: { upper: 120, lower: -15 }, right: { upper: 120, lower: -15 } },
};

// on the feet at the start of the first roll and at the end of the last one
export function rollPose(turns = 1): PersonPose {
  const done = Math.abs(turns);
  const tuck = Math.min(Math.max(Math.min(done, ROLLS - done) / TUCK_TURNS, 0), 1);
  return { turn: 1, moving: true, ...mixLimbs(UPRIGHT, TUCKED, tuck) };
}

// the lowest point of the turned person is on the floor
export function rollPlace({ turns, size, middleX, floorY }: RollParams): RestPlace {
  const unit = size / PERSON_FRAME;
  const angle = 360 * turns;
  const sin = Math.sin(radians(angle));
  const cos = Math.cos(radians(angle));
  const lowest = Math.max(...turnedOutline(rollPose(turns)).map(({ x, y, radius }) => x * sin + y * cos + radius));
  return {
    x: middleX - unit * (MIDDLE.x * cos - MIDDLE.y * sin),
    y: floorY - unit * (PERSON_FRAME - SOLE_Y) - unit * lowest,
    angle,
  };
}

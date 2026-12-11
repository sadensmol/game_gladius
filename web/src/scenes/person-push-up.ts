import { PERSON_FRAME, type PersonPose } from '../person-motion';
import { FOREARM, HAND_RADIUS, MIDDLE_X, UPPER_ARM, SHOULDER_Y, SOLE_Y, TOE_TIP } from './person-limbs';
import type { RestPlace } from './person-rest';

export type PushUpParams = {
  // 0 on straight arms, 1 down at the floor
  readonly depth: number;
  // the side of the square frame of the person, its middle and the line of its soles, in window pixels
  readonly size: number;
  readonly middleX: number;
  readonly floorY: number;
  // the person lies left of it
  readonly rightEnd: number;
};

// from the shoulder to the hand, in units of the person's frame
const STRAIGHT_ARM = 115;
const BENT_ARM = 48;
// of the drawing of a lying person, and the part of it behind the tips of the toes
const LYING_LENGTH = 360;
const BEHIND_TOES = 28;

function degrees(radians: number): number {
  return (180 * radians) / Math.PI;
}

// the angle beside the first side of a triangle, across from the third one
function angleBetween(first: number, second: number, across: number): number {
  return degrees(Math.acos((first ** 2 + second ** 2 - across ** 2) / (2 * first * second)));
}

function armReach(depth: number): number {
  return STRAIGHT_ARM + (BENT_ARM - STRAIGHT_ARM) * depth;
}

// the person looks to the right; the caller turns it face down
export function pushUpPose(depth: number): PersonPose {
  const reach = armReach(depth);
  // the hand stays in front of the shoulder, and the elbow bends to the feet
  const arm = {
    upper: 90 - angleBetween(UPPER_ARM, reach, FOREARM),
    lower: 90 + angleBetween(FOREARM, reach, UPPER_ARM),
  };
  const leg = { upper: 0, lower: 0 };
  return { turn: 1, moving: true, arms: { left: arm, right: arm }, legs: { left: leg, right: leg } };
}

// the head is on the right; the toes and the hands are on the floor
export function pushUpPlace({ depth, size, middleX, floorY, rightEnd }: PushUpParams): RestPlace {
  const unit = size / PERSON_FRAME;
  const hand = { x: MIDDLE_X + armReach(depth) + HAND_RADIUS, y: SHOULDER_Y };
  const turn = Math.atan2(TOE_TIP.y - hand.y, hand.x - TOE_TIP.x);
  const half = (unit * LYING_LENGTH) / 2;
  const toeX = Math.max(Math.min(middleX, rightEnd - half), half) - half + unit * BEHIND_TOES;
  return {
    x: toeX - unit * (TOE_TIP.x * Math.cos(turn) - TOE_TIP.y * Math.sin(turn)),
    y: floorY - unit * (PERSON_FRAME - SOLE_Y) - unit * (TOE_TIP.x * Math.sin(turn) + TOE_TIP.y * Math.cos(turn)),
    angle: degrees(turn),
  };
}

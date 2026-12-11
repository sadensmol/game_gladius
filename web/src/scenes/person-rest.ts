import type { ChairPart } from './kitchen';
import type { Box } from './room-geometry';
import type { TrainSeat } from './train-seats';

export type RestPart = 'bed' | 'sofa' | 'toilet' | 'bath' | ChairPart | TrainSeat;

// where the top left corner of the frame of a resting person is, and how the frame turns around it
export type RestPlace = { readonly x: number; readonly y: number; readonly angle: number };

// in the square frame of a person
const CHIN = 132 / 400;
const HIP = 262 / 400;
// only the head of a lying person is in sight; a person from here down is cut off
export const NECK = 130 / 400;

// shares of the bed: the chin is at the edge of the blanket, for every size of a person
const BLANKET_EDGE = 0.3;
const PILLOW_MIDDLE = 0.45;
// shares of the sofa
const LEFT_SEAT_MIDDLE = 0.24;
const SEAT_LINE = 0.7;
// the seat of a chair is as high as the table in front of it
const CHAIR_SEAT_LINE = 0.49;
const TOILET_SEAT_LINE = 0.66;
const TRAIN_SEAT_LINE = 0.52;
// shares of the bath
const BATHER_MIDDLE = 0.3;
const FOAM_LINE = 0.28;

export function isSitting(rest: RestPart | undefined): boolean {
  return rest !== undefined && !isCovered(rest);
}

// under the blanket or in the foam, with only the head out
export function isCovered(rest: RestPart | undefined): boolean {
  return rest === 'bed' || rest === 'bath';
}

function seat(thing: Box, seatLine: number, personSize: number): RestPlace {
  return { x: thing.x + thing.width / 2 - personSize / 2, y: thing.y + seatLine * thing.height - HIP * personSize, angle: 0 };
}

export function restPlace(part: RestPart, thing: Box, personSize: number): RestPlace {
  switch (part) {
    case 'bed':
      return {
        x: thing.x + BLANKET_EDGE * thing.width - CHIN * personSize,
        y: thing.y + PILLOW_MIDDLE * thing.height + personSize / 2,
        angle: -90,
      };
    case 'sofa':
      return {
        x: thing.x + LEFT_SEAT_MIDDLE * thing.width - personSize / 2,
        y: thing.y + SEAT_LINE * thing.height - HIP * personSize,
        angle: 0,
      };
    case 'chair1':
    case 'chair2':
    case 'chair3':
      return seat(thing, CHAIR_SEAT_LINE, personSize);
    case 'toilet':
      return seat(thing, TOILET_SEAT_LINE, personSize);
    case 'seat1':
    case 'seat2':
    case 'seat3':
    case 'seat4':
      return seat(thing, TRAIN_SEAT_LINE, personSize);
    case 'bath':
      return {
        x: thing.x + BATHER_MIDDLE * thing.width - personSize / 2,
        y: thing.y + FOAM_LINE * thing.height - NECK * personSize,
        angle: 0,
      };
  }
}

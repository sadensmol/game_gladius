import type { Box } from './room-geometry';
import type { TrainSeat } from './train-seats';

export type RestPart = 'bed' | 'sofa' | TrainSeat;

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
// a share of the height of a seat in a train
const TRAIN_SEAT_LINE = 0.52;

export function isSitting(rest: RestPart | undefined): boolean {
  return rest !== undefined && rest !== 'bed';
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
    case 'seat1':
    case 'seat2':
    case 'seat3':
    case 'seat4':
      return {
        x: thing.x + (thing.width - personSize) / 2,
        y: thing.y + TRAIN_SEAT_LINE * thing.height - HIP * personSize,
        angle: 0,
      };
  }
}

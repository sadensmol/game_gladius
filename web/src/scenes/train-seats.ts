import type { Box } from './room-geometry';

// left to right
export const TRAIN_SEATS = ['seat1', 'seat2', 'seat3', 'seat4'] as const;

export type TrainSeat = (typeof TRAIN_SEATS)[number];

type Picture = { readonly key: string; readonly url: string };

// one seat, in window pixels
export function trainSeatBox(seat: TrainSeat, width: number, height: number): Box {
  return { x: 0, y: 0, width: 0, height: 0 };
}

// who sits on which seat when the character boards; a seat that is not in the map is free
export function boardPassengers(random: () => number): ReadonlyMap<TrainSeat, Picture> {
  return new Map();
}

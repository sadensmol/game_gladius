import { PASSENGERS } from '../assets';
import { METRO_SIZES, metroLayout } from './metro-rooms';
import { type Box, roomScale, type Size } from './room-geometry';

// left to right
export const TRAIN_SEATS = ['seat1', 'seat2', 'seat3', 'seat4'] as const;

export type TrainSeat = (typeof TRAIN_SEATS)[number];

type Picture = { readonly key: string; readonly url: string };

// how many times as fast as usual the time runs on a seat
export const SEATED_PACE = 4;

// of the picture of a sitting person, in the 800x600 room
export const PASSENGER_SIZE: Size = { width: 150, height: 394 };

const SEAT_WIDTH = 150;
// in the picture of the benches
const SEAT_LEFTS: Readonly<Record<TrainSeat, number>> = { seat1: 0, seat2: 150, seat3: 480, seat4: 630 };
// how far the picture of a person reaches over the top of its seat
const PASSENGER_OVER_SEAT = 153;

export function isTrainSeat(part: string | undefined): part is TrainSeat {
  return TRAIN_SEATS.some((seat) => seat === part);
}

// one seat, in window pixels
export function trainSeatBox(seat: TrainSeat, width: number, height: number): Box {
  const scale = roomScale(width, height);
  const { benches } = metroLayout(width, height);
  return { x: benches.x + scale * SEAT_LEFTS[seat], y: benches.y, width: scale * SEAT_WIDTH, height: scale * METRO_SIZES.benches.height };
}

// of the person that sits on this seat
export function passengerBox(seat: TrainSeat, width: number, height: number): Box {
  const scale = roomScale(width, height);
  const { x, y } = trainSeatBox(seat, width, height);
  return { x, y: y - scale * PASSENGER_OVER_SEAT, width: scale * PASSENGER_SIZE.width, height: scale * PASSENGER_SIZE.height };
}

// who sits on which seat when the character boards; a seat that is not in the map is free
export function boardPassengers(random: () => number): ReadonlyMap<TrainSeat, Picture> {
  const draw = <T>(all: readonly T[], count: number): readonly T[] => {
    const left = [...all];
    return Array.from({ length: count }, () => left.splice(Math.floor(random() * left.length), 1)).flat();
  };
  const people = draw(PASSENGERS, random() < 0.5 ? 2 : 3);
  const seats = draw(TRAIN_SEATS, people.length);
  return new Map(
    seats.flatMap((seat, index) => {
      const picture = people[index];
      return picture === undefined ? [] : [[seat, picture] as const];
    }),
  );
}

import { type Box, doorBox, roomScale, type Size } from './room-geometry';

export const GROUND_FLOOR = 0;

// the floors where the lift starts and ends; a lift that waits has one floor for both
export type LiftTrip = { readonly from: number; readonly to: number };

export type LiftRide = {
  // the floor that the lift is on or left last
  readonly floor: number;
  // how much of the way to the next floor is behind
  readonly passedShare: number;
  readonly arrived: boolean;
};

// the part of a passing floor that shows behind the windows of the doors: its place in the window, and its crop as shares of the picture
export type Landing = { readonly box: Box; readonly cropTop: number; readonly cropHeight: number };

const FLOOR_MS = 1_000;
// in the picture of the lift doors
const GLASS_BOX: Box = { x: 22, y: 84, width: 106, height: 160 };

export const LANDING_SIZE: Size = GLASS_BOX;

export function liftRide(ms: number, { from, to }: LiftTrip): LiftRide {
  const passed = ms / FLOOR_MS;
  const whole = Math.min(Math.floor(passed), Math.abs(to - from));
  const arrived = whole === Math.abs(to - from);
  return { floor: from + Math.sign(to - from) * whole, passedShare: arrived ? 0 : passed - whole, arrived };
}

// the floor that the lift leaves and the next one, as high as the glass each
export function landings(width: number, height: number, { from, to }: LiftTrip, passedShare: number): readonly [Landing, Landing] {
  const scale = roomScale(width, height);
  const doors = doorBox(width, height);
  const way = Math.sign(to - from);
  // how many heights of the glass below it
  const at = (below: number): Landing => ({
    box: {
      x: doors.x + scale * GLASS_BOX.x,
      y: doors.y + scale * (GLASS_BOX.y + below * GLASS_BOX.height),
      width: scale * GLASS_BOX.width,
      height: scale * GLASS_BOX.height,
    },
    cropTop: Math.max(0, -below),
    cropHeight: 1 - Math.abs(below),
  });
  // on the way down the floors pass upward
  const leaving = way * passedShare;
  return [at(leaving), at(leaving - way)];
}

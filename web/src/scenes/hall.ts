import type { Box } from './room-geometry';

export type HallLayout = {
  readonly room: Box;
  readonly wallpaper: Box;
  readonly floor: Box;
  readonly sofa: Box;
  readonly pet: Box;
  readonly door: Box;
};

const NO_BOX: Box = { x: 0, y: 0, width: 0, height: 0 };

export function hallLayout(_width: number, _height: number): HallLayout {
  return { room: NO_BOX, wallpaper: NO_BOX, floor: NO_BOX, sofa: NO_BOX, pet: NO_BOX, door: NO_BOX };
}

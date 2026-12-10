// the top middle of the clock text, in window pixels
export type ClockPlace = { readonly x: number; readonly y: number; readonly fontSize: number; readonly maxWidth: number };

export function clockPlace(_width: number, _height: number): ClockPlace {
  return { x: 0, y: 0, fontSize: 0, maxWidth: 0 };
}

export function clockStripHeight(_width: number, _height: number): number {
  return 0;
}

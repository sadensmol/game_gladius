import { roomScale } from './room-geometry';

// the centre and the radius of a round button, in window pixels
export type ButtonPlace = { readonly x: number; readonly y: number; readonly radius: number };

// in the 800x600 room
export const BUTTON_RADIUS = 50;
// from the middle of a corner button to both edges of the window
export const BUTTON_INSET = 70;
export const BUTTON_PITCH = 120;
// of the white disc of a button, and the width of its black rim
export const BUTTON_ALPHA = 0.6;
export const BUTTON_BORDER_WIDTH = 4;

const HAND_RADIUS = 30;

// in pixels; in a window smaller than the 800x600 room it shrinks with the room
export function handRadius(width: number, height: number): number {
  return HAND_RADIUS * Math.min(roomScale(width, height), 1);
}

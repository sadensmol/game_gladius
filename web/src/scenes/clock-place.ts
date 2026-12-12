import { roomScale } from './room-geometry';

// the top middle of the clock text, in window pixels
export type ClockPlace = { readonly x: number; readonly y: number; readonly fontSize: number; readonly maxWidth: number };

// the white plate reaches this far around the words
export const CLOCK_PADDING = { x: 8, y: 3 };

const CLOCK_MARGIN = 2;
// at the size of the 800x600 room
const FONT_SIZE = 28;
const MIN_FONT_SIZE = 16;
const MAX_FONT_SIZE = 32;
const LINE_HEIGHT = 1.25;
// the settings button of the training screen ends here, at the size of the 800x600 room
const SETTINGS_BUTTON_RIGHT = 122;
const SETTINGS_BUTTON_GAP = 4;

function clockFontSize(width: number, height: number): number {
  return Math.min(Math.max(FONT_SIZE * roomScale(width, height), MIN_FONT_SIZE), MAX_FONT_SIZE);
}

export function clockPlace(width: number, height: number): ClockPlace {
  const side = SETTINGS_BUTTON_RIGHT * roomScale(width, height) + SETTINGS_BUTTON_GAP + CLOCK_PADDING.x;
  return { x: width / 2, y: CLOCK_MARGIN, fontSize: clockFontSize(width, height), maxWidth: Math.max(0, width - 2 * side) };
}

export function clockStripHeight(width: number, height: number): number {
  return LINE_HEIGHT * clockFontSize(width, height) + 2 * (CLOCK_PADDING.y + CLOCK_MARGIN)
    + LINE_HEIGHT * Math.min(Math.max(18 * roomScale(width, height), 12), 18) + 8 + 2;
}

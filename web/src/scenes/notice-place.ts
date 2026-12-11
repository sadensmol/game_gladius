import { clockPlace } from './clock-place';
import { metroSignPlace } from './metro-rooms';
import { roomScale } from './room-geometry';

// the top middle of the plate, in window pixels
export type NoticePlace = { readonly x: number; readonly y: number; readonly fontSize: number; readonly maxWidth: number };

// at the size of the 800x600 room
const FONT_SIZE = 22;
const MIN_FONT_SIZE = 16;
const MAX_FONT_SIZE = 28;
// of the sign of a station or of the McDonald's: its plate reaches this far over and under the words
const SIGN_LINE_HEIGHT = 1.25;
const SIGN_PADDING = 4;
const GAP = 4;

// under the sign, also where none hangs
export function noticePlace(width: number, height: number): NoticePlace {
  const { x, maxWidth } = clockPlace(width, height);
  const sign = metroSignPlace(width, height);
  const scale = roomScale(width, height);
  return {
    x,
    y: sign.y + SIGN_LINE_HEIGHT * sign.fontSize + 2 * SIGN_PADDING + GAP * scale,
    fontSize: Math.min(Math.max(FONT_SIZE * scale, MIN_FONT_SIZE), MAX_FONT_SIZE),
    maxWidth,
  };
}

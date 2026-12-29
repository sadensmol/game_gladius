import type { Box } from './room-geometry';

// in pixels: a button the finger must hit is never smaller than this
const MIN_TOUCH = 44;
const CLOSE_GAP = 4;

// the same middle, at least the smallest touch size
export function touchBox(box: Box): Box {
  const width = Math.max(MIN_TOUCH, box.width);
  const height = Math.max(MIN_TOUCH, box.height);
  return { x: box.x + (box.width - width) / 2, y: box.y + (box.height - height) / 2, width, height };
}

// a close button too small to touch would cover the board's own buttons when it grows, so it stands beside the board's top-right corner
export function closeTouchBox(close: Box, board: Box, windowWidth: number): Box {
  if (close.width >= MIN_TOUCH && close.height >= MIN_TOUCH) {
    return close;
  }
  const beside = { x: board.x + board.width + CLOSE_GAP, y: board.y, width: MIN_TOUCH, height: MIN_TOUCH };
  return beside.x + beside.width <= windowWidth ? beside : touchBox(close);
}

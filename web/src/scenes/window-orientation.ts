import { clockStripHeight } from './clock-place';

export type Orientation = 'portrait' | 'landscape';

// the part of the window below the clock strip decides, so a square window counts as landscape
export function windowOrientation(width: number, height: number): Orientation {
  return width > height - clockStripHeight(width, height) ? 'landscape' : 'portrait';
}

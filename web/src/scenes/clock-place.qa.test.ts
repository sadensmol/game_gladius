import { describe, expect, it, vi } from 'vitest';

import { clockPlace, clockStripHeight } from './clock-place';
import { buttonLayout, roomLayout } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

// a rendered line is taller than its font size; 1.2 is the usual line height of a sans-serif font
const LINE_HEIGHT = 1.2;
const MIN_FONT_SIZE = 16;
const MAX_FONT_SIZE = 32;

type WindowSize = { readonly width: number; readonly height: number };

const USUAL_WINDOWS: readonly WindowSize[] = [
  { width: 390, height: 844 },
  { width: 844, height: 390 },
  { width: 820, height: 1180 },
  { width: 1180, height: 820 },
  { width: 1280, height: 720 },
  { width: 1920, height: 1080 },
];

const EXTREME_WINDOWS: readonly WindowSize[] = [
  { width: 320, height: 480 },
  { width: 480, height: 320 },
  { width: 320, height: 2160 },
  { width: 3840, height: 480 },
  { width: 2160, height: 3840 },
  { width: 3840, height: 2160 },
];

function expectClockInItsPlace({ width, height }: WindowSize): void {
  const at = `${width}x${height}`;
  const { x, y, fontSize, maxWidth } = clockPlace(width, height);
  const strip = clockStripHeight(width, height);
  const { settings } = buttonLayout(width, height);

  expect(fontSize, `${at}: font size`).toBeGreaterThanOrEqual(MIN_FONT_SIZE);
  expect(fontSize, `${at}: font size`).toBeLessThanOrEqual(MAX_FONT_SIZE);
  expect(x, `${at}: in the middle`).toBeCloseTo(width / 2, 5);
  expect(maxWidth, `${at}: the widest text`).toBeGreaterThan(0);
  expect(x - maxWidth / 2, `${at}: clear of the settings button`).toBeGreaterThanOrEqual(settings.x + settings.radius);
  expect(x + maxWidth / 2, `${at}: as far from the right edge`).toBeLessThanOrEqual(width - settings.x - settings.radius);
  expect(y, `${at}: top edge inside the window`).toBeGreaterThanOrEqual(0);
  expect(y + fontSize * LINE_HEIGHT, `${at}: inside its strip`).toBeLessThanOrEqual(strip);
  expect(strip, `${at}: the strip ends above the emblem`).toBeLessThanOrEqual(roomLayout(width, height).emblem.y);
}

describe('the place of the clock', () => {
  it('is in the window, clear of the settings button and the emblem, on a phone, an iPad and a desktop', () => {
    for (const size of USUAL_WINDOWS) {
      expectClockInItsPlace(size);
    }
  });

  it('is in the window, clear of the settings button and the emblem, in very small, wide and tall windows', () => {
    for (const size of EXTREME_WINDOWS) {
      expectClockInItsPlace(size);
    }
  });
});

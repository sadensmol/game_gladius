import { describe, expect, it, vi } from 'vitest';

import { clockStripHeight } from './clock-place';
import { roomLayout } from './training';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const SMALLEST_SIDE = 320;
const LARGEST_SIDE = 3_840;
const STEP = 20;

describe("the clock over the emblem of the player's room", () => {
  it('leaves the emblem clear in windows of every shape, also in square ones (TECH-124 AC9)', () => {
    const covered: string[] = [];
    for (let width = SMALLEST_SIDE; width <= LARGEST_SIDE; width += STEP) {
      for (let height = SMALLEST_SIDE; height <= LARGEST_SIDE; height += STEP) {
        const { y } = roomLayout(width, height).emblem;
        // also a place that is no number is wrong
        if (!(y >= clockStripHeight(width, height))) {
          covered.push(`${width}x${height}`);
        }
      }
    }

    expect(covered, 'windows with the clock over the emblem').toEqual([]);
  });
});

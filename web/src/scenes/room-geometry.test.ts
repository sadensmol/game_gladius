import { describe, expect, it } from 'vitest';

import { roomScale, sideTiles, wallAndFloorTiles } from './room-geometry';

describe('room tiling at fractional scales', () => {
  it.each([
    { width: 820, height: 1180 },
    { width: 390, height: 844 },
    { width: 400, height: 300 },
  ])('uses one wall image when the wall fills $width by $height', ({ width, height }) => {
    expect(sideTiles(wallAndFloorTiles(width, height, roomScale(width, height)).wallpaper, width)).toHaveLength(1);
  });

  it('still tiles a real gap on both sides of a wide train wall', () => {
    const tiles = sideTiles({ x: 400, y: 0, width: 800, height: 420 }, 1600);
    expect(tiles).toHaveLength(3);
    expect(Math.min(...tiles.map(({ x }) => x))).toBeLessThanOrEqual(0);
    expect(Math.max(...tiles.map(({ x, width }) => x + width))).toBeGreaterThanOrEqual(1600);
  });
});

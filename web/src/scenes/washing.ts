import type * as Phaser from 'phaser';

export type WashPart = 'sink' | 'washbasin';

export const WASHING_MS = 2_000;

// the end of the tap, in the picture of the furniture
export const TAPS: Readonly<Record<WashPart, { readonly x: number; readonly y: number }>> = {
  sink: { x: 314, y: 118 },
  washbasin: { x: 204, y: 158 },
};
const WATER_COLOR = 0x8fd3f4;
const WATER_WIDTH = 10;
const WATER_HEIGHT = 40;
const FOAM_COLOR = 0xffffff;
const FOAM_EDGE_COLOR = 0xb9cbd3;
// the middle of each bubble under the tap, and its radius
const BUBBLES: readonly { readonly x: number; readonly y: number; readonly radius: number }[] = [
  { x: -30, y: 42, radius: 11 },
  { x: 30, y: 42, radius: 12 },
  { x: -14, y: 48, radius: 14 },
  { x: 14, y: 47, radius: 15 },
  { x: 0, y: 38, radius: 12 },
  { x: -22, y: 30, radius: 8 },
  { x: 24, y: 28, radius: 9 },
];
// how far a bubble goes up and down, and how long that takes
const BUBBLE_RISE = 8;
const BUBBLE_MS = 700;

// in units of the 800x600 room: the caller puts it at the tap
export function drawWash(graphics: Phaser.GameObjects.Graphics, passedMs: number): void {
  graphics.clear().fillStyle(WATER_COLOR).fillRect(-WATER_WIDTH / 2, 0, WATER_WIDTH, WATER_HEIGHT).fillStyle(FOAM_COLOR).lineStyle(2, FOAM_EDGE_COLOR);
  BUBBLES.forEach(({ x, y, radius }, index) => {
    const rise = BUBBLE_RISE * Math.sin((2 * Math.PI * passedMs) / BUBBLE_MS + index);
    graphics.fillCircle(x, y - rise, radius).strokeCircle(x, y - rise, radius);
  });
}

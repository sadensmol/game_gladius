import { describe, expect, it, vi } from 'vitest';

import { type Box, roomLayout } from './training';

vi.mock('phaser', () => ({
  Scene: class {
    constructor(_config: unknown) {}
  },
}));

const WALL_SHARE = 420 / 600;
const WALLPAPER_SHAPE = 800 / 420;
const FLOOR_SHAPE = 800 / 180;
const BEDSIDE_TABLE_SHAPE = 110 / 120;
const BED_SHAPE = 360 / 180;
const EDGE_SHARE = 0.05;
const BIGGER = 1.5;
const OLD_TABLE = { width: 110, height: 120 };
const OLD_BED = { width: 360, height: 180 };
const FLOOR_LINE_SHARE = 550 / 600;
// the pillow of the adult bed is the highest bedding, 46 of 180 down the bed picture
const BEDDING_TOP_SHARE = 46 / 180;
const PRECISION = 1e-6;
const SHAPE_DIGITS = 6;

type WindowSize = { readonly width: number; readonly height: number };

const SAFARI_LANDSCAPE_IPAD: WindowSize = { width: 1180, height: 740 };
const IPAD_PORTRAIT: WindowSize = { width: 820, height: 1180 };
const FULL_HD: WindowSize = { width: 1920, height: 1080 };
const PORTRAIT_PHONE: WindowSize = { width: 720, height: 1280 };

const WINDOW_SHAPES: readonly WindowSize[] = [
  { width: 1024, height: 768 },
  SAFARI_LANDSCAPE_IPAD,
  IPAD_PORTRAIT,
  { width: 768, height: 1024 },
  PORTRAIT_PHONE,
  FULL_HD,
  { width: 320, height: 240 },
  { width: 320, height: 2160 },
  { width: 3840, height: 480 },
  { width: 3840, height: 2160 },
  { width: 1, height: 1 },
];

function right(box: Box): number {
  return box.x + box.width;
}

function bottom(box: Box): number {
  return box.y + box.height;
}

function labelOf(window: WindowSize): string {
  return `${window.width}x${window.height}`;
}

function expectNoWhiteStripe(window: WindowSize): void {
  const { room, wallpaper, floor } = roomLayout(window.width, window.height);
  const label = labelOf(window);

  expect(room, `${label}: the room is the whole window`).toEqual({ x: 0, y: 0, width: window.width, height: window.height });
  expect(wallpaper.x, `${label}: no stripe at the left of the wallpaper`).toBeLessThanOrEqual(PRECISION);
  expect(wallpaper.y, `${label}: no stripe at the top`).toBeLessThanOrEqual(PRECISION);
  expect(right(wallpaper), `${label}: no stripe at the right of the wallpaper`).toBeGreaterThanOrEqual(window.width - PRECISION);
  expect(bottom(wallpaper), `${label}: no stripe between the wallpaper and the floor`).toBeGreaterThanOrEqual(floor.y - PRECISION);
  expect(floor.x, `${label}: no stripe at the left of the floor`).toBeLessThanOrEqual(PRECISION);
  expect(right(floor), `${label}: no stripe at the right of the floor`).toBeGreaterThanOrEqual(window.width - PRECISION);
  expect(bottom(floor), `${label}: no stripe at the bottom`).toBeGreaterThanOrEqual(window.height - PRECISION);
}

function expectWallpaperOverFloor(window: WindowSize): void {
  const { wallpaper, floor } = roomLayout(window.width, window.height);
  const label = labelOf(window);
  const wallBottom = WALL_SHARE * window.height;

  expect(floor.y, `${label}: the floor starts at 70 % of the window height`).toBeCloseTo(wallBottom, SHAPE_DIGITS);
  expect(wallpaper.x, `${label}: the wallpaper starts at the left edge`).toBeLessThanOrEqual(PRECISION);
  expect(right(wallpaper), `${label}: the wallpaper reaches the right edge`).toBeGreaterThanOrEqual(window.width - PRECISION);
  expect(wallpaper.y, `${label}: the wallpaper starts at the top edge`).toBeLessThanOrEqual(PRECISION);
  expect(bottom(wallpaper), `${label}: the wallpaper reaches the floor`).toBeGreaterThanOrEqual(wallBottom - PRECISION);
  expect(floor.x, `${label}: the floor starts at the left edge`).toBeLessThanOrEqual(PRECISION);
  expect(right(floor), `${label}: the floor reaches the right edge`).toBeGreaterThanOrEqual(window.width - PRECISION);
  expect(bottom(floor), `${label}: the floor reaches the bottom edge`).toBeGreaterThanOrEqual(window.height - PRECISION);
}

function expectCoverInOwnShape(part: string, box: Box, area: Box, shape: number, label: string): void {
  expect(box.width / box.height, `${label}: the ${part} keeps its shape`).toBeCloseTo(shape, SHAPE_DIGITS);
  expect(box.x, `${label}: the ${part} covers the left of its part`).toBeLessThanOrEqual(area.x + PRECISION);
  expect(box.y, `${label}: the ${part} covers the top of its part`).toBeLessThanOrEqual(area.y + PRECISION);
  expect(right(box), `${label}: the ${part} covers the right of its part`).toBeGreaterThanOrEqual(right(area) - PRECISION);
  expect(bottom(box), `${label}: the ${part} covers the bottom of its part`).toBeGreaterThanOrEqual(bottom(area) - PRECISION);
  const fitsWidth = Math.abs(box.width - area.width) <= PRECISION * Math.max(1, area.width);
  const fitsHeight = Math.abs(box.height - area.height) <= PRECISION * Math.max(1, area.height);
  expect(fitsWidth || fitsHeight, `${label}: the ${part} is scaled no more than it needs to cover its part`).toBe(true);
}

function expectWallpaperAndFloorKeepShape(window: WindowSize): void {
  const { wallpaper, floor } = roomLayout(window.width, window.height);
  const label = labelOf(window);
  const wallBottom = WALL_SHARE * window.height;

  expectCoverInOwnShape('wallpaper', wallpaper, { x: 0, y: 0, width: window.width, height: wallBottom }, WALLPAPER_SHAPE, label);
  expectCoverInOwnShape('floor', floor, { x: 0, y: wallBottom, width: window.width, height: window.height - wallBottom }, FLOOR_SHAPE, label);
}

function expectWholeInWindow(part: string, box: Box, window: WindowSize, label: string): void {
  expect(box.width, `${label}: ${part} width`).toBeGreaterThan(0);
  expect(box.height, `${label}: ${part} height`).toBeGreaterThan(0);
  expect(box.x, `${label}: the ${part} is not cut at the left`).toBeGreaterThanOrEqual(-PRECISION);
  expect(box.y, `${label}: the ${part} is not cut at the top`).toBeGreaterThanOrEqual(-PRECISION);
  expect(right(box), `${label}: the ${part} is not cut at the right`).toBeLessThanOrEqual(window.width + PRECISION);
  expect(bottom(box), `${label}: the ${part} is not cut at the bottom`).toBeLessThanOrEqual(window.height + PRECISION);
}

function expectFurnitureAtLeftOnFloor(window: WindowSize): void {
  const { floor, bedsideTable, bed } = roomLayout(window.width, window.height);
  const label = labelOf(window);

  expectWholeInWindow('bedside table', bedsideTable, window, label);
  expectWholeInWindow('bed', bed, window, label);
  expect(bedsideTable.width / bedsideTable.height, `${label}: the bedside table keeps its shape`).toBeCloseTo(BEDSIDE_TABLE_SHAPE, SHAPE_DIGITS);
  expect(bed.width / bed.height, `${label}: the bed keeps its shape`).toBeCloseTo(BED_SHAPE, SHAPE_DIGITS);
  expect(bedsideTable.x, `${label}: the bedside table stands at the left edge of the window`).toBeLessThanOrEqual(EDGE_SHARE * window.width);
  expect(bed.x, `${label}: the bed is right of the table, not over it`).toBeGreaterThanOrEqual(right(bedsideTable) - PRECISION);
  expect(bed.x - right(bedsideTable), `${label}: the bed is right next to the table`).toBeLessThanOrEqual(EDGE_SHARE * window.width);
  expect(bottom(bed), `${label}: the bed and the table stand on one floor line`).toBeCloseTo(bottom(bedsideTable), SHAPE_DIGITS);
  expect(bottom(bedsideTable), `${label}: the table feet are on the floor`).toBeGreaterThan(floor.y);
}

function roomScale(window: WindowSize): number {
  return Math.min(window.width / 800, window.height / 600);
}

function expectBiggerTable(window: WindowSize): void {
  const { bedsideTable } = roomLayout(window.width, window.height);
  const label = labelOf(window);

  expect(bedsideTable.width, `${label}: table width`).toBeCloseTo(BIGGER * OLD_TABLE.width * roomScale(window), SHAPE_DIGITS);
  expect(bedsideTable.height, `${label}: table height`).toBeCloseTo(BIGGER * OLD_TABLE.height * roomScale(window), SHAPE_DIGITS);
}

// the furniture grows up and to the right, so the left edge and the floor line stay
function expectBiggerFurnitureInPlace(window: WindowSize): void {
  const { bedsideTable, bed } = roomLayout(window.width, window.height);
  const label = labelOf(window);
  const floorLine = FLOOR_LINE_SHARE * window.height;

  expect(bedsideTable.x, `${label}: left edge of the table`).toBeCloseTo(24 * roomScale(window), SHAPE_DIGITS);
  expect(bed.x, `${label}: left edge of the bed`).toBeCloseTo(195 * roomScale(window), SHAPE_DIGITS);
  expect(bedsideTable.y, `${label}: top of the table`).toBeCloseTo(floorLine - BIGGER * OLD_TABLE.height * roomScale(window), SHAPE_DIGITS);
  expect(bed.y, `${label}: top of the bed`).toBeCloseTo(floorLine - BIGGER * OLD_BED.height * roomScale(window), SHAPE_DIGITS);
  expect(bottom(bedsideTable), `${label}: feet of the table`).toBeCloseTo(floorLine, SHAPE_DIGITS);
  expect(bottom(bed), `${label}: feet of the bed`).toBeCloseTo(floorLine, SHAPE_DIGITS);
  expectFurnitureAtLeftOnFloor(window);
}

function expectEmblemInMiddle(window: WindowSize): void {
  const { emblem } = roomLayout(window.width, window.height);
  const label = labelOf(window);

  expect(emblem.width, `${label}: emblem width`).toBeGreaterThan(0);
  expect(emblem.x + emblem.width / 2, `${label}: middle of the emblem from left to right`).toBeCloseTo(window.width / 2, SHAPE_DIGITS);
}

function expectEmblemWholeOnWall(window: WindowSize): void {
  const { emblem, bed } = roomLayout(window.width, window.height);
  const label = labelOf(window);

  expectWholeInWindow('emblem', emblem, window, label);
  expect(emblem.width, `${label}: the emblem stays round`).toBeCloseTo(emblem.height, SHAPE_DIGITS);
  expect(bottom(emblem), `${label}: the emblem ends above the floor`).toBeLessThanOrEqual(WALL_SHARE * window.height + PRECISION);
  expect(bottom(emblem), `${label}: the emblem ends above the bedding`).toBeLessThanOrEqual(bed.y + BEDDING_TOP_SHARE * bed.height + PRECISION);
}

describe('roomLayout', () => {
  it('covers the whole landscape iPad window in Safari with the room, with no white stripe (AC8)', () => {
    expectNoWhiteStripe(SAFARI_LANDSCAPE_IPAD);
  });

  it('leaves no white stripe in landscape, portrait, very wide, very tall, 4K and 1-pixel windows (AC8)', () => {
    for (const window of WINDOW_SHAPES) {
      expectNoWhiteStripe(window);
    }
  });

  it('lays the wallpaper over the upper 70 % and the floor below it, both from the left edge to the right edge (AC9)', () => {
    expectWallpaperOverFloor(FULL_HD);
  });

  it('lays the wallpaper and the floor edge to edge in landscape, portrait, very wide, very tall, 4K and 1-pixel windows (AC9)', () => {
    for (const window of WINDOW_SHAPES) {
      expectWallpaperOverFloor(window);
    }
  });

  it('keeps the wallpaper 800:420 and the floor 800:180 while each covers its part of a portrait window (AC10)', () => {
    expectWallpaperAndFloorKeepShape(PORTRAIT_PHONE);
  });

  it('keeps the wallpaper and the floor in shape in landscape, portrait, very wide, very tall, 4K and 1-pixel windows (AC10)', () => {
    for (const window of WINDOW_SHAPES) {
      expectWallpaperAndFloorKeepShape(window);
    }
  });

  it('stands the whole bedside table at the left edge and the whole bed right next to it on one floor line (AC11)', () => {
    expectFurnitureAtLeftOnFloor(FULL_HD);
  });

  it('keeps the bedside table and the bed whole, in shape and at the left edge in landscape, portrait, very wide, very tall, 4K and 1-pixel windows (AC11)', () => {
    for (const window of WINDOW_SHAPES) {
      expectFurnitureAtLeftOnFloor(window);
    }
  });

  it('shows a bedside table 1.5 times as wide and high as 110x120 in a 4:3 window (TECH-110 AC2)', () => {
    expectBiggerTable({ width: 800, height: 600 });
  });

  it('shows the bigger bedside table in windows of every shape (TECH-110 AC2)', () => {
    for (const window of WINDOW_SHAPES) {
      expectBiggerTable(window);
    }
  });

  it('stands the bigger table at the left edge and the bigger bed right next to it on the old floor line (TECH-110 AC3)', () => {
    expectBiggerFurnitureInPlace({ width: 800, height: 600 });
  });

  it('keeps the bigger table and bed whole, side by side and on the floor in windows of every shape (TECH-110 AC3)', () => {
    for (const window of WINDOW_SHAPES) {
      expectBiggerFurnitureInPlace(window);
    }
  });

  it('hangs the emblem in the middle between the left and right edges of an iPad, in landscape and portrait (TECH-114 AC1)', () => {
    for (const window of [SAFARI_LANDSCAPE_IPAD, IPAD_PORTRAIT]) {
      expectEmblemInMiddle(window);
    }
  });

  it('keeps the emblem in the middle, round and whole on the wall above the bed in windows of every shape (TECH-114 AC2)', () => {
    for (const window of WINDOW_SHAPES) {
      expectEmblemInMiddle(window);
      expectEmblemWholeOnWall(window);
    }
  });
});

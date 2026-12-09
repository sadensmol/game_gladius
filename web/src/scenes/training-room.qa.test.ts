import { describe, expect, it, vi } from 'vitest';

import { type Box, roomLayout } from './training';

vi.mock('phaser', () => ({
  Scene: class {
    constructor(_config: unknown) {}
  },
}));

const ROOM_WIDTH = 800;
const ROOM_HEIGHT = 600;
const WALL_SHARE = 420 / 600;
const CORNER_SHARE = 0.05;
const TOLERANCE = 0.5;

type WindowSize = { readonly width: number; readonly height: number };

const LANDSCAPE_IPAD: WindowSize = { width: 1024, height: 768 };

const WINDOWS: readonly WindowSize[] = [
  LANDSCAPE_IPAD,
  { width: 720, height: 1280 },
  { width: 768, height: 1024 },
  { width: 1920, height: 1080 },
  { width: 320, height: 240 },
];

const EXTREME_WINDOWS: readonly WindowSize[] = [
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

function expectNear(actual: number, expected: number, what: string): void {
  expect(Math.abs(actual - expected), `${what}: ${actual} against ${expected}`).toBeLessThanOrEqual(TOLERANCE);
}

function expectRoomFitsAndIsCentred(window: WindowSize): void {
  const { room } = roomLayout(window.width, window.height);
  const label = `${window.width}x${window.height}`;
  const scale = Math.min(window.width / ROOM_WIDTH, window.height / ROOM_HEIGHT);

  expect(room.width, `${label}: room width`).toBeGreaterThan(0);
  expect(room.height, `${label}: room height`).toBeGreaterThan(0);
  expect(room.width * 3, `${label}: the room is 4:3`).toBeCloseTo(room.height * 4, 3);
  expectNear(room.width, ROOM_WIDTH * scale, `${label}: the room is as large as the window allows`);
  expect(room.x, `${label}: room left inside the window`).toBeGreaterThanOrEqual(-TOLERANCE);
  expect(room.y, `${label}: room top inside the window`).toBeGreaterThanOrEqual(-TOLERANCE);
  expect(right(room), `${label}: room right inside the window`).toBeLessThanOrEqual(window.width + TOLERANCE);
  expect(bottom(room), `${label}: room bottom inside the window`).toBeLessThanOrEqual(window.height + TOLERANCE);
  expectNear(room.x, window.width - right(room), `${label}: left and right white margins`);
  expectNear(room.y, window.height - bottom(room), `${label}: top and bottom white margins`);
}

function expectTableAtLeftWallOnFloor(window: WindowSize): void {
  const { room, floor, bedsideTable } = roomLayout(window.width, window.height);
  const label = `${window.width}x${window.height}`;

  expect(bedsideTable.width, `${label}: table width`).toBeGreaterThan(0);
  expect(bedsideTable.height, `${label}: table height`).toBeGreaterThan(0);
  expect(bedsideTable.x, `${label}: the table is inside the left wall`).toBeGreaterThanOrEqual(room.x - TOLERANCE);
  expect(bedsideTable.x - room.x, `${label}: the table stands at the left wall`).toBeLessThanOrEqual(CORNER_SHARE * room.width + TOLERANCE);
  expect(bottom(bedsideTable), `${label}: the table feet are on the floor`).toBeGreaterThan(floor.y);
  expect(bottom(bedsideTable), `${label}: the table feet are inside the room`).toBeLessThanOrEqual(bottom(room) + TOLERANCE);
  expect(right(bedsideTable), `${label}: the table is in the left half of the room`).toBeLessThan(room.x + room.width / 2);
}

function expectBedNextToTable(window: WindowSize): void {
  const { room, floor, bedsideTable, bed } = roomLayout(window.width, window.height);
  const label = `${window.width}x${window.height}`;

  expect(bed.width, `${label}: bed width`).toBeGreaterThan(0);
  expect(bed.height, `${label}: bed height`).toBeGreaterThan(0);
  expect(bed.x, `${label}: the bed is right of the table, not over it`).toBeGreaterThanOrEqual(right(bedsideTable) - TOLERANCE);
  expect(bed.x - right(bedsideTable), `${label}: the bed is right next to the table`).toBeLessThanOrEqual(CORNER_SHARE * room.width + TOLERANCE);
  expectNear(bottom(bed), bottom(bedsideTable), `${label}: the bed and the table stand on the same floor line`);
  expect(bottom(bed), `${label}: the bed feet are on the floor`).toBeGreaterThan(floor.y);
  expect(right(bed), `${label}: the bed is inside the right wall`).toBeLessThanOrEqual(right(room) + TOLERANCE);
}

describe('roomLayout', () => {
  it('fills a landscape iPad window with the whole 4:3 room (AC5)', () => {
    const { room } = roomLayout(LANDSCAPE_IPAD.width, LANDSCAPE_IPAD.height);

    expectNear(room.x, 0, 'room left');
    expectNear(room.y, 0, 'room top');
    expectNear(room.width, LANDSCAPE_IPAD.width, 'room width');
    expectNear(room.height, LANDSCAPE_IPAD.height, 'room height');
  });

  it('keeps the room 4:3, inside the window and centred for phone, tablet, desktop and tiny windows (AC5)', () => {
    for (const window of WINDOWS) {
      expectRoomFitsAndIsCentred(window);
    }
  });

  it('keeps the room 4:3, inside the window and centred for very tall, very wide, 4K and 1-pixel windows (AC5)', () => {
    for (const window of EXTREME_WINDOWS) {
      expectRoomFitsAndIsCentred(window);
    }
  });

  it('covers the upper part of the room wall to wall with the wallpaper (AC1)', () => {
    for (const window of WINDOWS) {
      const { room, wallpaper } = roomLayout(window.width, window.height);
      const label = `${window.width}x${window.height}`;

      expect(wallpaper.height, `${label}: wallpaper height`).toBeGreaterThan(0);
      expectNear(wallpaper.x, room.x, `${label}: wallpaper left`);
      expectNear(wallpaper.y, room.y, `${label}: wallpaper top`);
      expectNear(wallpaper.width, room.width, `${label}: wallpaper width`);
      expectNear(wallpaper.height, WALL_SHARE * room.height, `${label}: wallpaper height`);
    }
  });

  it('lays the floor across the full room width below the wallpaper down to the room bottom (AC2)', () => {
    for (const window of WINDOWS) {
      const { room, wallpaper, floor } = roomLayout(window.width, window.height);
      const label = `${window.width}x${window.height}`;

      expect(floor.height, `${label}: floor height`).toBeGreaterThan(0);
      expectNear(floor.x, room.x, `${label}: floor left`);
      expectNear(floor.width, room.width, `${label}: floor width`);
      expectNear(floor.y, bottom(wallpaper), `${label}: the floor starts where the wallpaper ends`);
      expectNear(bottom(floor), bottom(room), `${label}: the floor reaches the room bottom`);
    }
  });

  it('stands the bedside table on the floor at the left wall (AC3)', () => {
    for (const window of WINDOWS) {
      expectTableAtLeftWallOnFloor(window);
    }
  });

  it('keeps the bedside table on the floor at the left wall in very tall, very wide, 4K and 1-pixel windows (AC3)', () => {
    for (const window of EXTREME_WINDOWS) {
      expectTableAtLeftWallOnFloor(window);
    }
  });

  it('stands the bed on the floor right next to the bedside table, to its right (AC4)', () => {
    for (const window of WINDOWS) {
      expectBedNextToTable(window);
    }
  });

  it('keeps the bed next to the bedside table in very tall, very wide, 4K and 1-pixel windows (AC4)', () => {
    for (const window of EXTREME_WINDOWS) {
      expectBedNextToTable(window);
    }
  });
});

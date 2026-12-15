import { describe, expect, it, vi } from 'vitest';

import { CITY_SCENERY_BACKDROP, CITY_WALLPAPER, METRO_FLOOR, METRO_WALLPAPER, STREET_FLOOR, TRAIN_FLOOR, TRAIN_WALLPAPER } from '../../assets';
import { CITY_STATIONS, WAY_STATIONS } from '../../metro';
import { type RoomName, buttonLayout } from '../../scenes/training';
import { boxOf, EVERY_WINDOW, FakeGame, FLOOR_TOP, type Picture, ROOM_HEIGHT, TOLERANCE, sceneAsset, expectStreetBackdrop } from '../club-entrance/fake-game';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const SIGHT_FILES: Readonly<Record<string, string>> = import.meta.glob('../../assets/images/sight-*.svg', { query: '?raw', import: 'default', eager: true });
const SEAM = 2;

type Place = { readonly room: RoomName; readonly from: RoomName; readonly wall: Picture; readonly floor: Picture };

const PLACES: readonly Place[] = [
  ...WAY_STATIONS.map((station) => ({ room: station, from: `${station}Street`, wall: METRO_WALLPAPER, floor: METRO_FLOOR }) as const),
  ...CITY_STATIONS.flatMap(
    (station) =>
      [
        { room: `${station}Street`, from: station, wall: CITY_WALLPAPER, floor: STREET_FLOOR },
        { room: `${station}Sight`, from: `${station}Street`, wall: CITY_SCENERY_BACKDROP, floor: STREET_FLOOR },
      ] as const,
  ),
  { room: 'firstTrainBack', from: 'stationSquare', wall: TRAIN_WALLPAPER, floor: TRAIN_FLOOR },
  { room: 'secondTrainBack', from: 'technicalUniversity', wall: TRAIN_WALLPAPER, floor: TRAIN_FLOOR },
];

function expectFilled(game: FakeGame, { room, wall, floor }: Place): void {
  const { width, height } = game.window;
  const floorTop = (height * FLOOR_TOP) / ROOM_HEIGHT;
  expectStreetBackdrop({ room, size: game.window, pictures: (picture) => game.pictures(picture) });
  const wallTop = wall === TRAIN_WALLPAPER ? floorTop - FLOOR_TOP * Math.min(width / 800, height / ROOM_HEIGHT) : 0;
  if (wallTop > TOLERANCE) {
    expect(game.shown().some(({ kind, colors }) => kind === 'graphics' && colors.includes(0xefe8d6)), `${room}: ceiling above the train wall`).toBe(true);
  }
  for (const { picture, top, bottom, shape } of [
    { picture: sceneAsset(room, 'wallpaper', wall), top: wallTop, bottom: floorTop,
      shape: sceneAsset(room, 'wallpaper', wall).key === 'tbilisi-sky' ? width / floorTop : 800 / 420 },
    { picture: floor, top: floorTop, bottom: height, shape: 800 / 180 },
  ]) {
    const label = `${room} in ${width}x${height}: ${picture.key}`;
    const boxes = game.pictures(picture).map(boxOf).sort((a, b) => a.left - b.left);
    expect(boxes.length, label).toBeGreaterThan(0);
    let right = 0;
    for (const box of boxes) {
      expect(box.width, `${label}: positive tile width`).toBeGreaterThan(0);
      expect(box.left, `${label}: no gap from the left edge or preceding tile`).toBeLessThanOrEqual(right + TOLERANCE);
      right = Math.max(right, box.left + box.width);
      expect(Math.abs(box.top - top), `${label}: top`).toBeLessThanOrEqual(SEAM);
      expect(box.top + box.height, `${label}: bottom`).toBeGreaterThanOrEqual(bottom - TOLERANCE);
      expect(Math.abs(box.height - box.width / shape), `${label}: unstretched tile`).toBeLessThanOrEqual(SEAM);
    }
    expect(right, `${label}: right edge`).toBeGreaterThanOrEqual(width - TOLERANCE);
  }
}

describe('a new place of the metro and the city', () => {
  it('fills the window, with the settings button, and the character walks and jumps (TECH-129 stops AC7)', () => {
    for (const place of PLACES) {
      const { room, from } = place;
      const game = new FakeGame({ room, from });
      expectFilled(game, place);
      const { settings } = buttonLayout(game.window.width, game.window.height);
      const buttons = game.shown().filter(({ kind, interactive, x, y }) => kind === 'circle' && interactive && Math.hypot(x - settings.x, y - settings.y) <= TOLERANCE);
      expect(buttons, `${room}: the settings button`).toHaveLength(1);

      const start = game.bodyMiddle();
      const away = start.x < game.window.width / 2 ? 'right' : 'left';
      game.holdButton(away, 200);
      expect(Math.abs(game.bodyMiddle().x - start.x), `${room}: a walk`).toBeGreaterThan(1);
      game.holdButton('up', 160);
      expect(game.bodyMiddle().y, `${room}: a jump`).toBeLessThan(start.y - 1);
    }
  });

  it('fills every other window, also after it turns (TECH-129 stops AC7)', () => {
    for (const place of PLACES) {
      const game = new FakeGame({ room: place.room, from: place.from });
      for (const size of EVERY_WINDOW) {
        game.resize(size);
        expectFilled(game, place);
      }
    }
  });

  it('has a sight of its own in each of ten parts of the city, with no words (TECH-129 stops AC7)', () => {
    const drawings = Object.values(SIGHT_FILES);
    expect(new Set(drawings).size, 'different sights').toBe(10);
    for (const [file, drawing] of Object.entries(SIGHT_FILES)) {
      expect(drawing, file).not.toMatch(/<text|<a[\s>]|<image|href="[^#]/);
    }
  });
});

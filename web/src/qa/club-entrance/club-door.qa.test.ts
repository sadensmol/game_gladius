import { describe, expect, it, vi } from 'vitest';

import { CLUB_DOOR, CLUB_DOOR_OPEN, CLUB_FLOOR, CLUB_WALLPAPER, FIGHTER, KNOCK, STREET_CORNER } from '../../assets';
import type { GameClock } from '../../game-clock';
import { clockStripHeight } from '../../scenes/clock-place';
import { buttonLayout } from '../../scenes/training';
import { clockAt, runUntil } from './clock-at';
import { type Box, boxOf, EVERY_WINDOW, FakeGame, FLOOR_TOP, IPAD_LANDSCAPE, ROOM_HEIGHT, ROOM_WIDTH, TOLERANCE, type WindowSize } from './fake-game';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const FRAME_MS = 20;
// the open door leads in within this time
const DOOR_TIME_MS = 1_000;
// the knock, and the way in
const KNOCK_TIME_MS = 3_000;
// between a door and the character that came through it, in the 800x600 room
const BESIDE_DOOR_GAP = 10;
// in the 400x400 frame of a person the drawing is 240 wide
const DRAWN_WIDTH_SHARE = 240 / 400;
// two pieces of a wall or a floor may lie over each other by this many pixels, so that no line shows between them
const SEAM = 2;

// the character in front of the club door
function atClubDoor(clock: GameClock): FakeGame {
  const game = new FakeGame({ room: 'clubStreet', from: 'universityStreet', kimonoOn: true }, { clock });
  game.approach('left');
  expect(game.isHandShown('left'), 'the hand on the club door').toBe(true);
  return game;
}

function inClub(size?: WindowSize): FakeGame {
  return new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true }, { clock: clockAt('tuesday', 9), size });
}

function expectOpen(game: FakeGame, when: string): void {
  game.expectDoor(CLUB_DOOR_OPEN, 'left');
  expect(game.pictures(CLUB_DOOR), `${when}: the closed door`).toEqual([]);
  expect(game.isHandCrossedOut('left'), `${when}: a crossed-out hand`).toBe(false);
}

function expectClosed(game: FakeGame, when: string): void {
  game.expectDoor(CLUB_DOOR, 'left');
  expect(game.pictures(CLUB_DOOR_OPEN), `${when}: the open door`).toEqual([]);
  expect(game.isHandCrossedOut('left'), `${when}: a crossed-out hand`).toBe(false);
}

// pieces in the shape of the picture, side by side over the whole width of the window, each from its top down to its end
function expectCovered(pieces: readonly Box[], size: { readonly width: number; readonly top: number; readonly bottom: number; readonly shape: number }, label: string): void {
  expect(pieces.length, `${label}: pieces`).toBeGreaterThan(0);
  let right = 0;
  for (const piece of [...pieces].sort((a, b) => a.left - b.left)) {
    expect(piece.left, `${label}: no gap`).toBeLessThanOrEqual(right + TOLERANCE);
    right = Math.max(right, piece.left + piece.width);
    expect(Math.abs(piece.top - size.top), `${label}: top ${piece.top} against ${size.top}`).toBeLessThanOrEqual(SEAM);
    expect(piece.top + piece.height, `${label}: down to its end`).toBeGreaterThanOrEqual(size.bottom - TOLERANCE);
    expect(Math.abs(piece.height - piece.width / size.shape), `${label}: shape`).toBeLessThanOrEqual(SEAM);
  }
  expect(right, `${label}: up to the right edge`).toBeGreaterThanOrEqual(size.width - TOLERANCE);
}

// the wall and the mats over the whole window, the trainer in the left half on the mats, the way out at the right end
function expectClubFills(game: FakeGame): void {
  const { width, height } = game.window;
  const floorTop = (height * FLOOR_TOP) / ROOM_HEIGHT;
  const roomScale = Math.min(width / ROOM_WIDTH, height / ROOM_HEIGHT);
  const wall = game.pictures(CLUB_WALLPAPER)[0];
  const worldAnchored = wall !== undefined && Math.abs(wall.x - (width - ROOM_WIDTH * roomScale) / 2) > TOLERANCE;
  for (const { picture, ...place } of [
    { picture: CLUB_WALLPAPER, top: 0, bottom: floorTop, shape: 800 / 420 },
    { picture: CLUB_FLOOR, top: floorTop, bottom: height, shape: 800 / 180 },
  ]) {
    expectCovered(game.pictures(picture).map(boxOf), { width, ...place }, `${picture.key} in ${width}x${height}`);
  }
  const trainers = game.pictures(FIGHTER).map(boxOf);
  expect(trainers, `the trainer in ${width}x${height}`).toHaveLength(1);
  for (const { left, top, width: trainerWidth, height: trainerHeight } of trainers) {
    const middle = left + trainerWidth / 2;
    const scale = Math.min(width / ROOM_WIDTH, height / ROOM_HEIGHT);
    const trainingLeft = worldAnchored ? game.doorAt('right').left - 640 * scale : (width - ROOM_WIDTH * scale) / 2;
    expect(middle > trainingLeft && middle < trainingLeft + 400 * scale, `the trainer in ${width}x${height}: in the left half of the training area`).toBe(true);
    expect(middle > 0 && middle < width, `the trainer in ${width}x${height}: visible`).toBe(true);
    const feet = top + trainerHeight;
    expect(feet > floorTop && feet <= height + TOLERANCE, `the trainer in ${width}x${height}: on the floor`).toBe(true);
  }
  game.expectDoor(CLUB_DOOR, 'right');
}

// the wall and the settings button are the only things there
function expectClockStripFree(game: FakeGame): void {
  const { width, height } = game.window;
  const strip = clockStripHeight(width, height);
  const { settings, gameSettings } = buttonLayout(width, height);
  const scale = Math.min(width / ROOM_WIDTH, height / ROOM_HEIGHT);
  const wall = game.pictures(CLUB_WALLPAPER)[0];
  const worldAnchored = wall !== undefined && Math.abs(wall.x - (width - ROOM_WIDTH * scale) / 2) > TOLERANCE;
  const settingsX = worldAnchored ? Math.max(settings.x, Math.max(22, settings.radius) + 8) : settings.x;
  const settingsY = worldAnchored ? Math.max(settings.y, Math.max(22, settings.radius) + 8) : settings.y;
  const gameSettingsX = worldAnchored ? Math.min(gameSettings.x, width - Math.max(22, gameSettings.radius) - 8) : gameSettings.x;
  const gameSettingsY = worldAnchored ? Math.max(gameSettings.y, Math.max(22, gameSettings.radius) + 8) : gameSettings.y;
  const over = game
    .shown()
    .filter((shown) => shown.kind !== 'graphics' && (shown.kind !== 'text' || shown.text !== '') && !game.pictures(CLUB_WALLPAPER).includes(shown))
    .filter(({ x, y }) => Math.hypot(x - settingsX, y - settingsY) > TOLERANCE)
    .filter((shown) => shown.kind !== 'circle' || Math.hypot(shown.x - gameSettingsX, shown.y - gameSettingsY) > TOLERANCE)
    .filter((shown) => boxOf(shown).top < strip - TOLERANCE);
  expect(
    over.map(({ kind, key, text }) => `${kind} ${key}${text}`),
    `under the clock in ${width}x${height}`,
  ).toEqual([]);
}

describe('the club door on the street', () => {
  it('stands open with a plain hand before the training (TECH-131 AC1)', () => {
    expectOpen(atClubDoor(clockAt('tuesday', 8)), 'on Tuesday at 8:00');
    expectOpen(atClubDoor(clockAt('saturday', 16, 59)), 'on Saturday at 16:59');
  });

  it('is closed with a plain hand after the start (TECH-131 AC2)', () => {
    expectClosed(atClubDoor(clockAt('thursday', 10)), 'on Thursday at 10:00');
    expectClosed(atClubDoor(clockAt('saturday', 23, 59)), 'on Saturday at 23:59');
  });

  it('is crossed out from midnight after a training day, and a tap does nothing (TECH-131 AC3)', () => {
    const clock = clockAt('tuesday', 23, 59);
    const game = atClubDoor(clock);
    expectClosed(game, 'on Tuesday at 23:59');

    runUntil(clock, 0, 0);
    game.run(FRAME_MS);
    expect(game.isHandShown('left'), 'the hand on Wednesday').toBe(true);
    expect(game.isHandCrossedOut('left'), 'the crossed-out hand on Wednesday').toBe(true);

    game.tapDoor('left');
    game.run(KNOCK_TIME_MS);
    expect(game.opened, 'rooms opened on Wednesday').toEqual([]);
    expect(game.sounds, 'sounds on Wednesday').toEqual([]);
    game.expectDoor(CLUB_DOOR, 'left');
  });

  it('gets a plain hand and opens at midnight before a training day (TECH-131 AC3)', () => {
    const clock = clockAt('wednesday', 23, 59);
    const game = atClubDoor(clock);
    expect(game.isHandCrossedOut('left'), 'the crossed-out hand on Wednesday').toBe(true);

    runUntil(clock, 0, 0);
    game.run(FRAME_MS);
    expectOpen(game, 'on Thursday at 0:00');
  });

  it('closes at the moment the training starts while the player stands there (TECH-131 AC4)', () => {
    const clock = clockAt('tuesday', 9, 59);
    const game = atClubDoor(clock);
    expectOpen(game, 'at 9:59');

    runUntil(clock, 10, 0);
    game.run(FRAME_MS);
    expectClosed(game, 'at 10:00');

    game.tapHand('left');
    game.run(KNOCK_TIME_MS);
    expect(game.sounds, 'sounds after a tap at 10:00').toContain(KNOCK.key);
  });

  it('lets in a player who tapped it just before the start, in time (TECH-131 AC4)', () => {
    const clock = clockAt('tuesday', 9, 59);
    const game = atClubDoor(clock);
    game.tapHand('left');
    game.run(FRAME_MS);
    runUntil(clock, 10, 0);
    game.run(FRAME_MS);
    expectOpen(game, 'after the tap at 9:59');

    game.run(DOOR_TIME_MS);
    expect(game.room, 'behind the door').toBe('club');
    expect(game.counters(), 'push-ups').toEqual([]);
    expect(game.sounds, 'sounds').not.toContain(KNOCK.key);
  });
});

describe('the way into the club', () => {
  it('leads through the open door to the trainer, and the right door leads back beside the club door (TECH-131 AC5)', () => {
    const game = atClubDoor(clockAt('tuesday', 9));
    game.tapHand('left');
    game.run(DOOR_TIME_MS);
    expect(game.room, 'behind the club door').toBe('club');
    expectClubFills(game);

    game.walk('right');
    expect(game.isHandShown('right'), 'the hand on the way out').toBe(true);
    expect(game.isHandCrossedOut('right'), 'a crossed-out hand on the way out').toBe(false);
    game.tapHand('right');
    game.run(DOOR_TIME_MS);
    expect(game.room, 'behind the way out').toBe('clubStreet');
    const { width } = boxOf(game.body());
    const door = game.doorAt('left');
    const gap = game.bodyMiddle().x - (DRAWN_WIDTH_SHARE * width) / 2 - (door.left + door.width);
    const scale = Math.min(IPAD_LANDSCAPE.width / ROOM_WIDTH, IPAD_LANDSCAPE.height / ROOM_HEIGHT);
    expect(Math.abs(gap - BESIDE_DOOR_GAP * scale), 'from the club door to the character').toBeLessThanOrEqual(TOLERANCE);
    game.expectDoor(STREET_CORNER, 'right');
  });

  it('opens into a club that fills every window, with only the wall under the clock (TECH-131 AC5)', () => {
    const resized = inClub({ width: 0, height: 0 });
    for (const size of EVERY_WINDOW) {
      resized.resize(size);
      for (const game of [inClub(size), resized]) {
        expectClubFills(game);
        expectClockStripFree(game);
      }
    }
  });

  it('goes with a knock on the closed door, which then opens (TECH-131 AC7)', () => {
    const game = atClubDoor(clockAt('tuesday', 11));
    game.tapHand('left');
    game.run(FRAME_MS);
    expect(game.sounds, 'sounds at the tap').toEqual([KNOCK.key]);
    expect(game.pictures(CLUB_DOOR), 'the closed door at the knock').toHaveLength(1);
    expect(game.pictures(CLUB_DOOR_OPEN), 'the open door at the knock').toEqual([]);

    let hasOpened = false;
    for (let passed = 0; passed < KNOCK_TIME_MS && game.opened.length === 0; passed += FRAME_MS) {
      hasOpened ||= game.pictures(CLUB_DOOR_OPEN).length === 1;
      game.run(FRAME_MS);
    }
    expect(hasOpened, 'the door opened after the knock').toBe(true);
    expect(game.opened, 'rooms opened').toEqual(['club']);
  });

  it('goes with one knock and opens once after several fast taps (TECH-131 AC7)', () => {
    const game = atClubDoor(clockAt('saturday', 18));
    for (let tap = 0; tap < 5; tap += 1) {
      game.tapDoor('left');
      game.run(100);
    }
    game.run(KNOCK_TIME_MS);
    expect(
      game.sounds.filter((key) => key === KNOCK.key),
      'knocks',
    ).toHaveLength(1);
    expect(game.opened, 'rooms opened').toEqual(['club']);
  });

  it('opens after the knock without its sound too (TECH-131 AC7)', () => {
    const game = new FakeGame({ room: 'clubStreet', from: 'universityStreet', kimonoOn: true }, { clock: clockAt('tuesday', 11), hasSounds: false });
    game.approach('left');
    game.tapHand('left');
    game.run(KNOCK_TIME_MS);
    expect(game.opened, 'rooms opened').toEqual(['club']);
  });
});

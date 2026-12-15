import { expect } from 'vitest';

import { GameClock } from '../../game-clock';
import { handPlace, type RoomName } from '../../scenes/training';
import { type End, type FakeGame, type Picture, type Shown, TOLERANCE } from '../club-entrance/fake-game';

export type HandName = Parameters<typeof handPlace>[0];

// of real time
export const MINUTE_MS = 3_000;
export const LEG_MS = 3 * MINUTE_MS;
// the open door leads on within this time
export const DOOR_TIME_MS = 1_000;

const FRAME_MS = 20;
const SLOW_FRAME_MS = 250;
const TRAIN_PERIOD_MS = 10 * MINUTE_MS;
// in pixels
const CLOSE_ENOUGH = 20;
const STEP_MS = 60;
const MAX_STEPS = 80;

// the clock and the game run along together
export function pass(game: FakeGame, clock: GameClock, ms: number): void {
  for (let passed = 0; passed < ms; passed += SLOW_FRAME_MS) {
    clock.run(SLOW_FRAME_MS);
    game.run(SLOW_FRAME_MS, SLOW_FRAME_MS);
  }
}

// in one long frame
export function jump(game: FakeGame, clock: GameClock, ms: number): void {
  clock.run(ms);
  game.run(FRAME_MS);
}

// this many minutes of the game clock after a full ten
export function clockAtMinute(minute: number): GameClock {
  const clock = new GameClock();
  clock.run(minute * MINUTE_MS);
  return clock;
}

// to the next moment so many minutes after a full ten
export function jumpToMinute(game: FakeGame, clock: GameClock, minute: number): void {
  // a real millisecond is a third of one of the clock
  const now = (3 * clock.totalMs()) % TRAIN_PERIOD_MS;
  jump(game, clock, (minute * MINUTE_MS - now + TRAIN_PERIOD_MS) % TRAIN_PERIOD_MS);
}

// until the thing is behind the middle of the character, or the way ends
export function walkTo(game: FakeGame, part: HandName): void {
  if (['door', 'leftDoor', 'school', 'restaurant'].includes(part)) game.approachPart(part);
  else {
    const goal = game.handAt(part).x;
    for (let step = 0; step < MAX_STEPS && Math.abs(goal - game.bodyMiddle().x) > CLOSE_ENOUGH; step += 1) {
      game.holdButton(goal < game.bodyMiddle().x ? 'left' : 'right', STEP_MS, STEP_MS / 2);
    }
  }
  game.run(FRAME_MS);
}

export function isHandAt(game: FakeGame, part: HandName): boolean {
  const { x, y } = game.handAt(part);
  return game.shown().some((shown) => shown.kind === 'circle' && shown.interactive && Math.hypot(shown.x - x, shown.y - y) <= TOLERANCE);
}

export function expectHand(game: FakeGame, part: HandName): void {
  expect(isHandAt(game, part), `${game.room}: the hand of "${part}"`).toBe(true);
}

export function tapHand(game: FakeGame, part: HandName): void {
  game.tap(game.handAt(part));
  game.run(FRAME_MS);
}

// walks up to a thing and taps its hand
export function use(game: FakeGame, part: HandName): void {
  walkTo(game, part);
  expectHand(game, part);
  tapHand(game, part);
}

// walks to the door at this end and through it
export function goThrough(game: FakeGame, end: End, to: RoomName): void {
  const from = game.room;
  const before = game.elapsedMs;
  game.approach(end);
  game.run(Math.max(0, 40_000 - (game.elapsedMs - before)), 500);
  expect(game.isHandShown(end), `${from}: the hand at the ${end} end`).toBe(true);
  game.tapHand(end);
  game.run(DOOR_TIME_MS);
  expect(game.room, `behind the ${end} door of ${from}`).toBe(to);
}

// through the doors of a train that stands open
export function goThroughTrainDoors(game: FakeGame, to: RoomName): void {
  const from = game.room;
  use(game, 'trainDoor');
  game.run(DOOR_TIME_MS);
  expect(game.room, `behind the train doors of ${from}`).toBe(to);
}

// far from the door nothing opens it, and at the door several taps open it once
export function expectDoorOnlyInFront(game: FakeGame, end: End, to: RoomName): void {
  const label = `${game.room}, the ${end} end`;
  game.retreat(end);
  expect(game.isHandShown(end), `${label}: the hand far from it`).toBe(false);
  game.tapDoor(end);
  game.run(DOOR_TIME_MS);
  expect(game.opened, `${label}: places opened from afar`).toEqual([]);

  game.approach(end);
  for (let tap = 0; tap < 3; tap += 1) {
    game.tapHand(end);
    game.run(100);
  }
  game.run(DOOR_TIME_MS);
  expect(game.opened, `${label}: places opened in front of it`).toEqual([to]);
}

export function expectPicture(game: FakeGame, picture: Picture, count = 1): readonly Shown[] {
  const found = game.pictures(picture);
  expect(found, `${game.room}: pictures "${picture.key}"`).toHaveLength(count);
  return found;
}

// all the words on the screen
export function words(game: FakeGame): string {
  return game.texts().join('\n');
}

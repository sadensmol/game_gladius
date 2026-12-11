import { expect } from 'vitest';

import { GIRL, GIRL_SITTING } from '../../assets';
import { handPlace } from '../../scenes/training';
import { boxOf, type FakeGame, type Picture, type Point, TOLERANCE } from '../club-entrance/fake-game';
import { expectPicture, type HandName, tapHand, use } from '../metro-stops/moves';

const FRAME_MS = 20;
const WALK_MS = 300;
// the water and the foam show, and are gone
const WASHING_MS = 500;
const WASHED_MS = 4_000;

function placeOf(game: FakeGame, picture: Picture): Point {
  const [box] = expectPicture(game, picture).map(boxOf);
  return box === undefined ? { x: 0, y: 0 } : { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

// the thing lies under its hand, a tap gives it to the character, and the next one puts it back
export function expectTakes(game: FakeGame, item: HandName, picture: Picture): void {
  const { width, height } = game.window;
  const hand = handPlace(item, width, height);
  const isInPlace = (): boolean => {
    const { x, y } = placeOf(game, picture);
    return Math.hypot(x - hand.x, y - hand.y) <= hand.radius;
  };
  expect(isInPlace(), `the ${item} under its hand`).toBe(true);

  use(game, item);
  const before = placeOf(game, picture);
  const away = hand.x < width / 2 ? 'right' : 'left';
  game.holdButton(away, WALK_MS);
  const way = placeOf(game, picture).x - before.x;
  expect(away === 'right' ? way : -way, `the way of the ${item} in the hand`).toBeGreaterThan(1);

  use(game, item);
  expect(isInPlace(), `the ${item} put back`).toBe(true);
}

// sits down on a thing and stands up where it stood
export function expectSits(game: FakeGame, part: HandName): void {
  const stood = game.bodyMiddle();
  tapHand(game, part);
  expectPicture(game, GIRL_SITTING);
  expectPicture(game, GIRL, 0);
  // the arrows do not move a sitting character
  const [seat] = game.pictures(GIRL_SITTING).map(({ x }) => x);
  game.holdButton('left', WALK_MS);
  expect(
    game.pictures(GIRL_SITTING).map(({ x }) => x),
    `${part}: the place of the sitting character`,
  ).toEqual([seat]);

  tapHand(game, part);
  expectPicture(game, GIRL_SITTING, 0);
  expectStands(game, stood, part);
}

export function expectStands(game: FakeGame, { x, y }: Point, label: string): void {
  expectPicture(game, GIRL);
  const now = game.bodyMiddle();
  expect(Math.hypot(now.x - x, now.y - y), `${label}: from where the character stood`).toBeLessThanOrEqual(TOLERANCE);
}

// the number of things on the screen and their colors
function look(game: FakeGame): string {
  return game
    .shown()
    .map(({ kind, key, colors }) => `${kind} ${key} ${colors.join()}`)
    .sort()
    .join('\n');
}

export function expectWashes(game: FakeGame, part: HandName): void {
  const before = look(game);
  tapHand(game, part);
  game.run(WASHING_MS);
  expect(look(game), `${part}: the screen during the wash`).not.toBe(before);
  game.run(WASHED_MS);
  expect(look(game), `${part}: the screen after the wash`).toBe(before);
  game.run(FRAME_MS);
}

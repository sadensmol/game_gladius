import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { STAR } from '../../assets';
import { boxOf, FakeGame } from '../club-entrance/fake-game';
import { BOY_PLAYER, FakeMeeting, live, meetIn, otherBody, otherHands } from './fake-meeting';

vi.mock('phaser', () => ({
  Loader: { Events: { COMPLETE: 'complete', FILE_COMPLETE: 'filecomplete' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const SOON_MS = 500;
const JUMP_MS = 300;
const STARS_MS = 4_000;

let meeting: FakeMeeting;

// away from both doors of the passage, and where the other one stands when it is at the same place
function inPassage(): { readonly game: FakeGame; readonly x: number } {
  const game = new FakeGame({ room: 'passage', from: 'stationSquare' });
  game.holdButton('right', 600);
  live(game, SOON_MS);
  const x = meeting.sent.at(-1)?.character.x;
  expect(x, 'the place that the game sends').toBeTypeOf('number');
  return { game, x: x ?? 0 };
}

// the highest places of this character and of the other one
function highest(game: FakeGame, ms: number): { readonly own: number; readonly other: number } {
  const places: { readonly own: number; readonly other: number }[] = [];
  for (let passed = 0; passed < ms; passed += 50) {
    live(game, 50);
    places.push({ own: game.body().y, other: otherBody(game).y });
  }
  return { own: Math.min(...places.map(({ own }) => own)), other: Math.min(...places.map(({ other }) => other)) };
}

beforeEach(() => {
  vi.useFakeTimers();
  meeting = new FakeMeeting();
  meetIn(meeting);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('a high five', () => {
  it('is a hand on the character near by: a tap sends it, both jump and stars show (TECH-129 together AC22)', () => {
    const { game, x } = inPassage();
    meeting.players = [{ ...BOY_PLAYER, x }];
    live(game, SOON_MS);
    const floor = { own: game.body().y, other: otherBody(game).y };
    const hands = otherHands(game);
    expect(hands, 'hands on the other character').toHaveLength(1);
    const body = boxOf(otherBody(game));
    for (const hand of hands) {
      expect(hand.x > body.left && hand.x < body.left + body.width && hand.y > body.top && hand.y < body.top + body.height, 'the hand on the body').toBe(true);
      game.tap({ x: hand.x, y: hand.y });
    }

    const top = highest(game, JUMP_MS);
    expect(meeting.given, 'high fives sent').toEqual([BOY_PLAYER.id]);
    expect(game.pictures(STAR).length, 'stars').toBeGreaterThan(0);
    expect(top.own, 'the own jump').toBeLessThan(floor.own - 1);
    expect(top.other, 'the jump of the other one').toBeLessThan(floor.other - 1);
    live(game, STARS_MS);
    expect(game.pictures(STAR), 'stars at the end').toEqual([]);
  });

  it('of the other player makes both jump here too (TECH-129 together AC22)', () => {
    const { game, x } = inPassage();
    meeting.players = [{ ...BOY_PLAYER, x }];
    live(game, SOON_MS);
    const floor = { own: game.body().y, other: otherBody(game).y };
    meeting.comingFives = [BOY_PLAYER.id];

    const top = highest(game, JUMP_MS);
    expect(game.pictures(STAR).length, 'stars').toBeGreaterThan(0);
    expect(top.own, 'the own jump').toBeLessThan(floor.own - 1);
    expect(top.other, 'the jump of the other one').toBeLessThan(floor.other - 1);
    expect(meeting.given, 'high fives sent back').toEqual([]);
  });

  it('needs a character near by (TECH-129 together AC22)', () => {
    const { game, x } = inPassage();
    meeting.players = [{ ...BOY_PLAYER, x: 1 }];
    live(game, SOON_MS);
    otherBody(game);
    expect(otherHands(game), 'hands on a character far away').toEqual([]);
    meeting.players = [{ ...BOY_PLAYER, x }];
    live(game, STARS_MS);
    expect(otherHands(game), 'hands on a character near by').toHaveLength(1);
  });

  it('is one, also after several fast taps (TECH-129 together AC22)', () => {
    const { game, x } = inPassage();
    meeting.players = [{ ...BOY_PLAYER, x }];
    live(game, SOON_MS);
    const [hand] = otherHands(game);
    expect(hand, 'the hand on the other character').toBeDefined();
    const place = { x: hand?.x ?? 0, y: hand?.y ?? 0 };
    for (let tap = 0; tap < 4; tap += 1) {
      game.tap(place);
      live(game, 200);
    }
    expect(meeting.given, 'high fives sent').toEqual([BOY_PLAYER.id]);
  });
});

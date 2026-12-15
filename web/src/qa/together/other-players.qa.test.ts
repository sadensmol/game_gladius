import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BOY_GI } from '../../assets';
import type { SharedAppearance } from '../../meet/wire';
import type { RoomName } from '../../scenes/training';
import { clockAt } from '../club-entrance/clock-at';
import { FakeGame, TOLERANCE } from '../club-entrance/fake-game';
import { clockAtMinute, goThrough, jump, LEG_MS, MINUTE_MS } from '../metro-stops/moves';
import { BOY_PLAYER, FakeMeeting, live, meetIn, otherBodies, otherBody } from './fake-meeting';

vi.mock('phaser', () => ({
  Loader: { Events: { COMPLETE: 'complete', FILE_COMPLETE: 'filecomplete' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

// what one player does shows to the other one within this time
const SOON_MS = 500;
const LONG_MS = 4_000;
// of the girl that FakeGame plays
const SHARED: Omit<SharedAppearance, 'x'> = { pose: 'stand', gender: 'girl', age: 30, kimono: 'white', belt: 'white' };

let meeting: FakeMeeting;

function play(room: RoomName, from: RoomName, clock = clockAt('tuesday', 9)): FakeGame {
  return new FakeGame({ room, from, kimonoOn: true }, { clock });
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

describe('another player in the same place', () => {
  it('shows as a character in its kimono, and is gone at once when it goes away (TECH-129 together AC20)', () => {
    for (const [room, from] of [
      ['varketili', 'street'],
      ['firstTrain', 'varketili'],
      ['passage', 'stationSquare'],
      ['universityStreet', 'technicalUniversity'],
      ['clubStreet', 'universityStreet'],
      ['club', 'clubStreet'],
      ['samgori', 'samgoriStreet'],
      ['samgoriSight', 'samgoriStreet'],
    ] as const) {
      const game = play(room, from);
      meeting.players = [BOY_PLAYER];
      live(game, SOON_MS);
      otherBody(game);
      live(game, LONG_MS);
      const body = otherBody(game);
      expect(
        game.pictures(BOY_GI).filter(({ x, y, depth }) => depth === body.depth && Math.hypot(x - body.x, y - body.y) <= TOLERANCE),
        `${room}: the remote character's kimono`,
      ).toHaveLength(1);

      meeting.players = [];
      live(game, 100);
      expect(otherBodies(game), `${room}: a character that went away`).toEqual([]);
    }
  });

  it('walks, jumps and does push-ups on this screen within half a second (TECH-129 together AC20)', () => {
    const game = play('club', 'clubStreet');
    meeting.players = [{ ...BOY_PLAYER, x: 0.2 }];
    live(game, LONG_MS);
    const start = { ...otherBody(game) };
    meeting.players = [{ ...BOY_PLAYER, x: 0.6 }];
    live(game, SOON_MS);
    expect(otherBody(game).x, 'the start of a walk').toBeGreaterThan(start.x + 1);
    live(game, LONG_MS);
    expect(otherBody(game).x, 'the end of the walk').toBeGreaterThan(start.x + 0.15 * game.window.width);

    meeting.players = [{ ...BOY_PLAYER, x: 0.6, pose: 'jump' }];
    const heights: number[] = [];
    for (let passed = 0; passed < SOON_MS; passed += 100) {
      live(game, 100);
      heights.push(otherBody(game).y);
    }
    expect(Math.min(...heights), 'a jump').toBeLessThan(start.y - 1);

    meeting.players = [{ ...BOY_PLAYER, x: 0.6, pose: 'stand' }];
    live(game, LONG_MS);
    expect(Math.abs(otherBody(game).y - start.y), 'after the jump').toBeLessThanOrEqual(TOLERANCE);
    meeting.players = [{ ...BOY_PLAYER, x: 0.6, pose: 'pushUp' }];
    live(game, SOON_MS);
    expect(Math.abs(otherBody(game).angle), 'a push-up').toBeGreaterThan(10);
  });

  it('gets the place, the walk and the jump of this one (TECH-129 together AC20)', () => {
    const game = play('passage', 'stationSquare');
    live(game, SOON_MS);
    const first = meeting.sent.at(-1);
    expect(first, 'on entry').toEqual({ place: 'passage', character: { ...SHARED, belt: 'white', x: expect.any(Number) } });

    for (const { end, x } of [
      { end: 'right', x: 1 },
      { end: 'left', x: 0 },
    ] as const) {
      game.walk(end);
      live(game, SOON_MS);
      expect(meeting.sent.at(-1)?.character.x, `x at the ${end} end`).toBeCloseTo(x, 2);
    }
    game.holdButton('up', 100);
    live(game, SOON_MS);
    expect(meeting.sent.map(({ character }) => character.pose), 'poses').toContain('jump');
  });

  it('is not in the street of the house, and neither is this one (TECH-129 together AC20)', () => {
    const game = play('varketili', 'street');
    meeting.players = [BOY_PLAYER];
    live(game, SOON_MS);
    otherBody(game);
    const sent = meeting.sent.length;
    expect(sent, 'messages at Varketili').toBeGreaterThan(0);

    goThrough(game, 'left', 'street');
    live(game, SOON_MS);
    expect(meeting.aways, 'messages on leaving').toBeGreaterThan(0);
    expect(meeting.sent.map(({ place }) => place), 'places').not.toContain('street');
    expect(meeting.sent.at(-1)?.place, 'the qualified home street').toBe('varketiliStreet');
    expect(otherBodies(game), 'characters in the public home street').toHaveLength(1);
    meeting.players = [];
    live(game, 100);
    expect(otherBodies(game), 'a player who left the street').toEqual([]);
  });
});

describe('players with different clocks', () => {
  it('meet in the same train at any station of their rides (TECH-129 together AC21)', () => {
    const carriageKeys: (string | undefined)[] = [];
    for (const { from, clock, legs } of [
      { from: 'varketili', clock: clockAtMinute(1), legs: 0 },
      { from: 'isani', clock: clockAt('thursday', 20), legs: 3 },
    ] as const) {
      const game = play('firstTrain', from, clock);
      jump(game, clock, legs * LEG_MS + MINUTE_MS);
      const time = clock.totalMs();
      meeting.players = [BOY_PLAYER];
      live(game, SOON_MS);
      const carriage = meeting.sent.at(-1)?.place;
      expect(carriage, `the retained train from ${from}`).toBeTypeOf('string');
      expect(carriage, 'an unscheduled retained ride cannot claim a public train').not.toBe('firstTrain');
      expect(carriage).not.toMatch(/^ft-\d+$/);
      carriageKeys.push(carriage);
      otherBody(game);
      expect(clock.totalMs(), 'the own clock').toBe(time);
      meeting.players = [];
    }
    expect(carriageKeys[0], 'unrelated retained rides stay isolated').not.toBe(carriageKeys[1]);
  });

  it('keep the door of the club each by its own clock (TECH-129 together AC21)', () => {
    for (const { day, isCrossedOut } of [
      { day: 'monday', isCrossedOut: true },
      { day: 'tuesday', isCrossedOut: false },
    ] as const) {
      const game = play('clubStreet', 'universityStreet', clockAt(day, 9));
      meeting.players = [BOY_PLAYER];
      live(game, SOON_MS);
      otherBody(game);
      game.approach('left');
      expect(game.isHandCrossedOut('left'), `the club door on ${day}`).toBe(isCrossedOut);
    }
  });
});

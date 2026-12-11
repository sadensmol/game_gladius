import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { FakeGame } from '../qa/club-entrance/fake-game';
import { BOY_PLAYER, FakeMeeting, live, meetIn, otherBody } from '../qa/together/fake-meeting';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('finishes remote position catch-up within half a second across window shapes', () => {
  const meeting = new FakeMeeting();
  meetIn(meeting);
  const game = new FakeGame({ room: 'passage', from: 'stationSquare' }, { size: { width: 1280, height: 720 } });
  meeting.players = [{ ...BOY_PLAYER, x: 0 }];
  live(game, 500);
  for (let elapsed = 100; elapsed < 2184; elapsed += 100) {
    meeting.players = [{ ...BOY_PLAYER, x: elapsed / 2184 }];
    live(game, 100);
  }
  meeting.players = [{ ...BOY_PLAYER, x: 1 }];
  live(game, 500);
  const afterBudget = otherBody(game).x;
  live(game, 2000);
  expect(afterBudget).toBeCloseTo(otherBody(game).x, 1);
});

it('sends bounded push-up progress, pauses, and the next tap without changing the penalty', () => {
  const meeting = new FakeMeeting();
  meetIn(meeting);
  const game = new FakeGame({ room: 'club', from: 'clubStreet', late: true });
  live(game, 1500);
  game.tapPushUp();
  live(game, 300);
  expect(meeting.sent.at(-1)?.character).toEqual(expect.objectContaining({ pose: 'pushUp', pushUpMs: 300 }));
  live(game, 1200);
  expect(game.counters()).toEqual(['1 / 100']);
  expect(meeting.sent.at(-1)?.character).not.toHaveProperty('pushUpMs');
  game.tapPushUp();
  live(game, 300);
  expect(meeting.sent.at(-1)?.character).toEqual(expect.objectContaining({ pose: 'pushUp', pushUpMs: 300 }));
  expect(game.counters()).toEqual(['2 / 100']);
});

it('holds remote straight arms during a pause and draws later push-up progress', () => {
  const meeting = new FakeMeeting();
  meetIn(meeting);
  const game = new FakeGame({ room: 'club', from: 'clubStreet' });
  const paused = { ...BOY_PLAYER, pose: 'pushUp' as const };
  meeting.players = [paused];
  live(game, 700);
  const straightArms = otherBody(game).angle;
  live(game, 200);
  expect(otherBody(game).angle, 'no unrequested repetitions during a pause').toBeCloseTo(straightArms);
  const moving = { ...paused, pushUpMs: 300 };
  meeting.players = [moving];
  live(game, 50);
  expect(Math.abs(otherBody(game).angle - straightArms), 'the next repetition').toBeGreaterThan(1);
  meeting.players = [paused];
  live(game, 50);
  expect(otherBody(game).angle, 'back on straight arms').toBeCloseTo(straightArms);
});

import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import { STAR } from '../../assets';
import type { Meeting } from '../../meet/meeting';
import { clockAt } from '../club-entrance/clock-at';
import { boxOf, FakeGame } from '../club-entrance/fake-game';
import { BOY_PLAYER, FakeMeeting, meetIn, otherBody, otherHands } from '../together/fake-meeting';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

function until(game: FakeGame, reached: () => boolean): void {
  for (let ms = 0; ms < 120_000 && !reached(); ms += 100) game.run(100);
  expect(reached(), 'the complete requested activity state must be reached').toBe(true);
}

function tapCommand(game: FakeGame, words: string): void {
  const label = game.shown().find((shown) => shown.kind === 'text' && shown.text === words);
  assert(label !== undefined, `the ${words} command must be present`);
  const box = boxOf(label);
  game.tap({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
}

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null, setItem: () => undefined });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('club high-five eligibility', () => {
  it('suppresses either busy participant and restores working actions after preparation and practice without losing progress (TECH-129 B10)', () => {
    const meeting = new FakeMeeting();
    const transport: Meeting = meeting;
    const publish = vi.spyOn(transport, 'here');
    meetIn(transport);
    const game = new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true }, {
      clock: clockAt('tuesday', 9), hasSounds: false, player: { age: 30 },
    });
    const initial = meeting.sent.at(-1);
    assert(initial !== undefined);
    meeting.players = [{ ...BOY_PLAYER, x: initial.character.x }];
    game.run(100);
    otherBody(game);
    expect(publish.mock.calls.at(-1)?.[2], 'warm-up must publish unavailability separately from appearance').toBe(true);
    expect(otherHands(game), 'no local offer during warm-up').toEqual([]);
    meeting.comingFives = [BOY_PLAYER.id];
    game.run(100);
    expect(meeting.given).toEqual([]);
    expect(game.pictures(STAR)).toEqual([]);
    expect(game.texts(), 'refused attempts must not skip preparation').not.toContain('Practice');

    until(game, () => game.texts().includes('Practice') && publish.mock.calls.at(-1)?.[2] === false);
    const prepared = meeting.sent.at(-1);
    assert(prepared !== undefined);
    meeting.players = [{ ...BOY_PLAYER, x: prepared.character.x, busy: true }];
    game.run(100);
    otherBody(game);
    expect(otherHands(game), 'a locally free player must not offer an unavailable remote peer a hand').toEqual([]);
    meeting.comingFives = [BOY_PLAYER.id];
    game.run(100);
    expect(meeting.given).toEqual([]);
    expect(game.pictures(STAR)).toEqual([]);

    meeting.players = [{ ...BOY_PLAYER, x: prepared.character.x, busy: false }];
    until(game, () => otherHands(game).length === 1 && publish.mock.calls.at(-1)?.[2] === false);
    const [firstHand] = otherHands(game);
    assert(firstHand !== undefined);
    game.tap(firstHand);
    expect(meeting.given, 'working local action after preparation').toEqual([BOY_PLAYER.id]);
    expect(game.pictures(STAR).length).toBeGreaterThan(0);
    game.run(1_400);
    expect(game.pictures(STAR)).toEqual([]);

    tapCommand(game, 'Practice');
    game.run(1_800);
    expect(publish.mock.calls.at(-1)?.[2], 'active practice must publish unavailability').toBe(true);
    expect(otherHands(game), 'no local offer during demonstration').toEqual([]);
    meeting.comingFives = [BOY_PLAYER.id];
    game.run(100);
    expect(meeting.given).toEqual([BOY_PLAYER.id]);
    expect(game.pictures(STAR)).toEqual([]);

    until(game, () => game.texts().includes('Frame') && game.texts().some((words) => words.includes('0 / 3')));
    tapCommand(game, 'Frame');
    until(game, () => game.texts().some((words) => words.includes('1 / 3')) && game.texts().includes('Hip escape'));
    expect(publish.mock.calls.at(-1)?.[2]).toBe(true);
    expect(otherHands(game), 'no local offer while an answer is retained').toEqual([]);
    meeting.comingFives = [BOY_PLAYER.id];
    game.run(100);
    expect(meeting.given).toEqual([BOY_PLAYER.id]);
    expect(game.pictures(STAR)).toEqual([]);
    expect(game.texts(), 'refused interaction must preserve the accepted lesson answer').toEqual(expect.arrayContaining([expect.stringContaining('1 / 3'), 'Hip escape']));

    tapCommand(game, 'Close');
    until(game, () => otherHands(game).length === 1 && publish.mock.calls.at(-1)?.[2] === false && game.texts().includes('Practice'));
    const [lastHand] = otherHands(game);
    assert(lastHand !== undefined);
    game.tap(lastHand);
    expect(meeting.given, 'working local action after practice closes').toEqual([BOY_PLAYER.id, BOY_PLAYER.id]);
    expect(game.pictures(STAR).length).toBeGreaterThan(0);
    expect(game.room).toBe('club');
    expect(game.texts(), 'preparation remains complete').toContain('Practice');
  });
});

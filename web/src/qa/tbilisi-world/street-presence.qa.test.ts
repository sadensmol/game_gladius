import { afterEach, describe, expect, it, vi } from 'vitest';

import { STAR } from '../../assets';
import { roomScale } from '../../scenes/room-geometry';
import { boxOf, FakeGame } from '../club-entrance/fake-game';
import { BOY_PLAYER, FakeMeeting, meetIn, otherBodies, otherBody, otherHands } from '../together/fake-meeting';
import { portal } from './observations';

vi.mock('phaser', () => ({ Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } }, Scene: class {} }));
afterEach(() => vi.restoreAllMocks());

describe('street world presence', () => {
  it('puts two independent clients at the same landmark after equal walks in different views', () => {
    const clients = [];
    for (const size of [{ width: 800, height: 600 }, { width: 1180, height: 820 }]) {
      vi.restoreAllMocks();
      const meeting = new FakeMeeting();
      meetIn(meeting);
      const game = new FakeGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true }, { size });
      game.holdButton('right', 1_400, 20);
      game.run(20);
      const x = meeting.sent.at(-1)?.character.x ?? expect.fail('missing street presence');
      meeting.players = [{ ...BOY_PLAYER, x: 0.5 }];
      for (let frame = 0; frame < 20 && otherBodies(game).length !== 1; frame += 1) game.run(20);
      const peer = boxOf(otherBody(game));
      clients.push({ x, peerFromEntrance: (peer.left + peer.width / 2 - portal(game, 'leftDoor').x) / roomScale(size.width, size.height) });
      expect(meeting.sent.at(-1)?.character).toEqual({ x, pose: 'stand', gender: 'girl', age: 30, kimono: 'white', belt: 'white' });
    }
    expect(clients[1]?.x, 'same physical walk must advertise the same world center').toBeCloseTo(clients[0]?.x ?? NaN, 2);
    expect(clients[1]?.peerFromEntrance, 'x=0.5 has one landmark position on both clients').toBeCloseTo(clients[0]?.peerFromEntrance ?? NaN, 2);
  });

  it('keeps local and peer world positions unchanged through idle rotation and a zero-sized view', () => {
    const meeting = new FakeMeeting();
    meetIn(meeting);
    const game = new FakeGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true }, { size: { width: 800, height: 600 } });
    game.holdButton('right', 400, 20);
    game.run(20);
    meeting.players = [{ ...BOY_PLAYER, x: 0.5 }];
    for (let frame = 0; frame < 20 && otherBodies(game).length !== 1; frame += 1) game.run(20);
    const x = meeting.sent.at(-1)?.character.x ?? expect.fail('missing street presence');
    const peer = boxOf(otherBody(game));
    const peerFromEntrance = peer.left + peer.width / 2 - portal(game, 'leftDoor').x;
    for (const size of [{ width: 390, height: 844 }, { width: 1180, height: 820 }, { width: 3840, height: 480 }]) {
      game.resize(size);
      game.run(200, 20);
      expect(meeting.sent.at(-1)?.character.x, 'rotation cannot move the player in shared space').toBe(x);
      const rotated = boxOf(otherBody(game));
      expect((rotated.left + rotated.width / 2 - portal(game, 'leftDoor').x) / roomScale(size.width, size.height)).toBeCloseTo(peerFromEntrance, 2);
    }
    game.resize({ width: 0, height: 0 });
    game.run(200, 20);
    expect(meeting.sent.every(({ character }) => Number.isFinite(character.x) && character.x >= 0 && character.x <= 1)).toBe(true);
    game.resize({ width: 800, height: 600 });
    game.run(200, 20);
    expect(meeting.sent.at(-1)?.character.x).toBe(x);
  });

  it('uses world reach for a high five instead of compressing distant players into the viewport', () => {
    const meeting = new FakeMeeting();
    meetIn(meeting);
    const game = new FakeGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true }, { size: { width: 800, height: 600 } });
    game.holdButton('right', 400, 20);
    game.run(20);
    const x = meeting.sent.at(-1)?.character.x ?? expect.fail('missing street presence');
    meeting.players = [{ ...BOY_PLAYER, x: x + 0.04 }];
    game.run(400, 20);
    const distant = boxOf(otherBody(game));
    expect(distant.left + distant.width / 2 - game.bodyMiddle().x, 'four percent of a wide street is beyond the 75-unit hand reach').toBeGreaterThan(75);
    expect(otherHands(game), 'a distant street peer cannot offer an action').toHaveLength(0);
    meeting.players = [{ ...BOY_PLAYER, x: x + 0.01 }];
    game.run(400, 20);
    const hands = otherHands(game);
    expect(hands, 'coming into world reach restores the high-five action').toHaveLength(1);
    game.tap(hands[0] ?? expect.fail('no nearby high-five hand'));
    for (let frame = 0; frame < 20 && (meeting.given.length !== 1 || game.pictures(STAR).length !== 3); frame += 1) game.run(20);
    expect(meeting.given).toEqual([BOY_PLAYER.id]);
    expect(game.pictures(STAR)).toHaveLength(3);
  });
});

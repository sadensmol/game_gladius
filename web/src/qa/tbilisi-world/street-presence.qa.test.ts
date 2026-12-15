import { afterEach, describe, expect, it, vi } from 'vitest';

import { GIRL, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE, STAR } from '../../assets';
import { boxOf, FakeGame, type Shown } from '../club-entrance/fake-game';
import { BOY_PLAYER, FakeMeeting, meetIn, otherBodies, otherBody, otherHands } from '../together/fake-meeting';
import { portal } from './observations';

vi.mock('phaser', () => ({ Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } }, Scene: class {} }));
afterEach(() => vi.restoreAllMocks());

const WIRE_HALF_STEP = 0.0005;
const FRACTION_EPSILON = 1e-9;
const MIDPOINT_EPSILON = 1e-6;
const RELAY_BODY_PICTURES = [GIRL, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE] as const;

function frontage(game: FakeGame): ReturnType<typeof boxOf> {
  const drawings = game.shown().filter(({ kind, key }) => kind === 'image' && key === 'tbilisi-frontage-samgori');
  expect(drawings, 'one independently drawn Samgori frontage').toHaveLength(1);
  const box = boxOf(drawings[0] ?? expect.fail('missing drawn frontage'));
  expect(box.width, 'the frontage supplies a real measured span').toBeGreaterThan(0);
  return box;
}

function center(body: Shown): number {
  const box = boxOf(body);
  return box.left + box.width / 2;
}

function fromEntrance(game: FakeGame, body: Shown): number {
  const entrance = boxOf(portal(game, 'leftDoor'));
  return (center(body) - entrance.left - entrance.width / 2) / frontage(game).width;
}

function publication(game: FakeGame, meeting: FakeMeeting, body = game.body()) {
  const frame = frontage(game);
  const fraction = (center(body) - frame.left) / frame.width;
  const packet = meeting.sent.at(-1) ?? expect.fail('missing street presence');
  expect(packet.place).toBe('samgoriStreet');
  expect(Math.abs(packet.character.x - fraction), 'published x matches the observed local center with only wire rounding')
    .toBeLessThanOrEqual(WIRE_HALF_STEP + FRACTION_EPSILON);
  expect(packet.character).toEqual({ x: Math.round(fraction * 1000) / 1000, pose: 'stand', gender: 'girl', age: 30, kimono: 'white', belt: 'white' });
  return { packet, body, localFromEntrance: fromEntrance(game, body) };
}

function midpointPeer(game: FakeGame, maxFrames = 20): number {
  for (let frame = 0; frame < maxFrames; frame += 1) {
    const bodies = otherBodies(game);
    const body = bodies[0];
    const span = frontage(game);
    if (bodies.length === 1 && body !== undefined && Math.abs(center(body) - span.left - span.width / 2) <= MIDPOINT_EPSILON) break;
    game.run(20);
  }
  const body = otherBody(game);
  const span = frontage(game);
  expect(center(body), 'incoming x=0.5 must occupy the independently drawn frontage midpoint')
    .toBeCloseTo(span.left + span.width / 2, 6);
  return fromEntrance(game, body);
}

function relayPacket(game: FakeGame, meeting: FakeMeeting, sender: ReturnType<typeof publication>): void {
  meeting.players = [{ ...sender.packet.character, id: BOY_PLAYER.id }];
  for (let frame = 0; frame < 20; frame += 1) {
    const bodies = RELAY_BODY_PICTURES.flatMap((picture) => game.pictures(picture)).filter(({ depth }) => depth === -1.5);
    const body = bodies[0];
    if (bodies.length === 1 && body !== undefined && Math.abs(fromEntrance(game, body) - sender.localFromEntrance) <= WIRE_HALF_STEP + FRACTION_EPSILON) break;
    game.run(20);
  }
  const bodies = RELAY_BODY_PICTURES.flatMap((picture) => game.pictures(picture)).filter(({ depth }) => depth === -1.5);
  expect(bodies, 'one remote actor draws the actual published appearance').toHaveLength(1);
  const peer = bodies[0] ?? expect.fail('missing relayed peer');
  expect(Math.abs(fromEntrance(game, peer) - sender.localFromEntrance), 'relayed peer and observed sender occupy the same entrance-relative position')
    .toBeLessThanOrEqual(WIRE_HALF_STEP + FRACTION_EPSILON);
}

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
      const observed = publication(game, meeting);
      meeting.players = [{ ...BOY_PLAYER, x: 0.5 }];
      const peerFromEntrance = midpointPeer(game);
      expect(publication(game, meeting, observed.body).packet.character.x, 'peer arrival cannot change the local publication')
        .toBe(observed.packet.character.x);
      clients.push({ game, meeting, ...observed, peerFromEntrance });
    }
    const sender = clients[0] ?? expect.fail('missing observed sender');
    const receiver = clients[1] ?? expect.fail('missing observed receiver');
    expect(receiver.packet.character.x, 'same physical walk must advertise the same world center').toBe(sender.packet.character.x);
    expect(receiver.peerFromEntrance, 'x=0.5 has one landmark position on both clients').toBeCloseTo(sender.peerFromEntrance, 9);
    relayPacket(receiver.game, receiver.meeting, sender);
    publication(receiver.game, receiver.meeting, receiver.body);
    for (const size of [{ width: 390, height: 844 }, { width: 820, height: 1180 }, { width: 3840, height: 480 }, { width: 800, height: 600 }]) {
      receiver.game.resize(size);
      relayPacket(receiver.game, receiver.meeting, sender);
      expect(publication(receiver.game, receiver.meeting, receiver.body).packet.character.x, 'rotation cannot move the receiving local actor')
        .toBe(receiver.packet.character.x);
    }
  });

  it('keeps local and peer world positions unchanged through idle rotation and a zero-sized view', () => {
    const meeting = new FakeMeeting();
    meetIn(meeting);
    const game = new FakeGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true }, { size: { width: 800, height: 600 } });
    game.holdButton('right', 400, 20);
    game.run(20);
    meeting.players = [{ ...BOY_PLAYER, x: 0.5 }];
    const observed = publication(game, meeting);
    const x = observed.packet.character.x;
    const peerFromEntrance = midpointPeer(game);
    for (const size of [{ width: 390, height: 844 }, { width: 1180, height: 820 }, { width: 3840, height: 480 }]) {
      game.resize(size);
      game.run(200, 20);
      expect(publication(game, meeting, observed.body).packet.character.x, 'rotation cannot move the player in shared space').toBe(x);
      expect(midpointPeer(game, 0), 'rotation preserves the independently anchored peer landmark').toBeCloseTo(peerFromEntrance, 9);
    }
    game.resize({ width: 0, height: 0 });
    game.run(200, 20);
    expect(meeting.sent.every(({ character }) => Number.isFinite(character.x) && character.x >= 0 && character.x <= 1)).toBe(true);
    game.resize({ width: 800, height: 600 });
    game.run(200, 20);
    expect(publication(game, meeting, observed.body).packet.character.x).toBe(x);
    expect(midpointPeer(game, 0)).toBeCloseTo(peerFromEntrance, 9);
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

import type * as Phaser from 'phaser';
import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import { STAR } from '../../assets';
import { pushUpButtonPlace } from '../../scenes/club';
import { buttonLayout, handPlace, TrainingScene } from '../../scenes/training';
import { BOY_PLAYER, FakeMeeting, meetIn } from '../together/fake-meeting';
import { FakeKeyboardGame, FRAME_MS } from './fake-keyboard-game';

type Circle = Pick<Phaser.GameObjects.Arc, 'x' | 'y' | 'displayWidth' | 'visible'> & { readonly interactive: boolean };

const runtime = vi.hoisted(() => ({ circles: [] as Circle[], images: [] as Phaser.GameObjects.Image[] }));

vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Loader: { Events: { COMPLETE: 'complete', FILE_COMPLETE: 'filecomplete' } },
  Scene: class {
    constructor() {
      if (!(this instanceof TrainingScene)) return;
      runtime.circles = [];
      runtime.images = [];
      let factory: unknown;
      Object.defineProperty(this, 'add', {
        get: () => factory,
        set: (value: Phaser.GameObjects.GameObjectFactory) => {
          const circle = value.circle.bind(value);
          value.circle = (...args) => {
            const hit = circle(...args);
            if ('interactive' in hit && typeof hit.interactive === 'boolean') runtime.circles.push(hit as Circle);
            return hit;
          };
          const image = value.image.bind(value);
          value.image = (...args) => {
            const picture = image(...args);
            runtime.images.push(picture);
            return picture;
          };
          factory = value;
        },
      });
    }
  },
}));

const WINDOW = { width: 1180, height: 820 };
const SETTLE_LIMIT_MS = 2_000;
const CROSS_ROOM_MS = 10_000;
const KNOWN_BUTTONS = [
  ...Object.values(buttonLayout(WINDOW.width, WINDOW.height)),
  pushUpButtonPlace(WINDOW.width, WINDOW.height),
  ...(['door', 'leftDoor', 'trainDoor', 'restaurant'] as const).map((part) => handPlace(part, WINDOW.width, WINDOW.height)),
];

let meeting: FakeMeeting;

function peerHands(): readonly Circle[] {
  return runtime.circles.filter((circle) => circle.visible && circle.interactive
    && KNOWN_BUTTONS.every((known) => Math.hypot(circle.x - known.x, circle.y - known.y) > 0.5));
}

function until(game: FakeKeyboardGame, reached: () => boolean): void {
  for (let elapsed = 0; elapsed < SETTLE_LIMIT_MS && !reached(); elapsed += FRAME_MS) game.run(FRAME_MS);
  expect(reached(), 'the complete peer-hand state becomes observable').toBe(true);
}

beforeEach(() => {
  meeting = new FakeMeeting();
  meetIn(meeting);
});

afterEach(() => { vi.restoreAllMocks(); });

describe('Space on a peer hand', () => {
  it('uses an eligible peer once, celebrates, and preserves busy, cooldown and held-repeat guards', () => {
    const game = new FakeKeyboardGame({ room: 'passage', from: 'stationSquare' });
    game.holdKey('ArrowRight', 600);
    const own = meeting.sent.at(-1)?.character;
    assert(own !== undefined);
    meeting.players = [{ ...BOY_PLAYER, x: own.x, busy: true }];
    until(game, () => runtime.images.some((image) => image.visible && image.depth === -1.5) && peerHands().length === 0);
    game.tapKey('Space');
    expect(meeting.given, 'a busy peer cannot receive a high five').toEqual([]);
    expect(game.isPictureShown(STAR)).toBe(false);

    meeting.players = [{ ...BOY_PLAYER, x: own.x }];
    until(game, () => peerHands().length === 1 && runtime.images.some((image) => image.visible && image.depth === -1.5));
    expect(game.isHandShown('leftDoor')).toBe(false);
    expect(game.isHandShown('door')).toBe(false);
    const remote = runtime.images.find((image) => image.visible && image.depth === -1.5);
    assert(remote !== undefined);
    const floor = { own: game.place().y, peer: remote.y };
    let highestOwn = floor.own;
    let highestPeer = floor.peer;

    game.keyDown('Space');
    for (let elapsed = 0; elapsed < 300; elapsed += FRAME_MS) {
      game.run(FRAME_MS);
      highestOwn = Math.min(highestOwn, game.place().y);
      highestPeer = Math.min(highestPeer, remote.y);
    }
    expect.soft(meeting.given, 'Space sends the displayed peer id').toEqual([BOY_PLAYER.id]);
    expect.soft(game.isPictureShown(STAR), 'the high five produces celebration stars').toBe(true);
    expect.soft(highestOwn, 'the local character celebrates').toBeLessThan(floor.own - 1);
    expect.soft(highestPeer, 'the peer celebrates').toBeLessThan(floor.peer - 1);
    game.keyUp('Space');
    game.tapKey('Space');
    expect.soft(meeting.given, 'a fresh press within the cooldown sends no duplicate').toEqual([BOY_PLAYER.id]);

    game.keyDown('Space');
    for (let repeat = 0; repeat < 3; repeat += 1) {
      game.repeatKey('Space');
      game.run(500);
    }
    expect.soft(meeting.given, 'a held repeat stays one even after the cooldown ends').toEqual([BOY_PLAYER.id]);
    game.keyUp('Space');
    game.tapKey('Space');
    expect.soft(meeting.given, 'a fresh press after cooldown works again').toEqual([BOY_PLAYER.id, BOY_PLAYER.id]);
    game.run(1_400);
    const sentBeforePointer = meeting.given.length;
    const hand = peerHands()[0];
    assert(hand !== undefined);
    game.tap(hand);
    until(game, () => meeting.given.length === sentBeforePointer + 1 && game.isPictureShown(STAR));
    expect(meeting.given.at(-1), 'the same hand still works through its pointer path').toBe(BOY_PLAYER.id);
  });

  it.each([{ nearest: 'peer', peerX: 0 }, { nearest: 'room', peerX: 0.1 }] as const)(
    'selects the nearer $nearest hand when peer and room hands coexist', ({ nearest, peerX }) => {
      const game = new FakeKeyboardGame({ room: 'passage', from: 'stationSquare' });
      game.holdKey('ArrowLeft', CROSS_ROOM_MS);
      meeting.players = [{ ...BOY_PLAYER, x: peerX }];
      until(game, () => peerHands().length === 1 && game.isHandShown('leftDoor'));
      const peer = peerHands()[0];
      assert(peer !== undefined);
      const peerDistance = Math.abs(peer.x - game.middleX());
      const roomDistance = Math.abs(game.hand('leftDoor').x - game.middleX());
      if (nearest === 'peer') expect(peerDistance).toBeLessThan(roomDistance);
      else expect(roomDistance).toBeLessThan(peerDistance);

      game.tapKey('Space');
      game.run(1_000);
      expect.soft(meeting.given, 'only the nearest eligible hand acts').toEqual(nearest === 'peer' ? [BOY_PLAYER.id] : []);
      expect(game.opened, 'the peer hand must not open the farther room door').toEqual(nearest === 'room' ? ['stationSquare'] : []);
    },
  );
});

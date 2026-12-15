import { afterEach, expect, it, vi } from 'vitest';

import { GIRL_SITTING, MUG, PASSENGERS } from '../../assets';
import { GameClock } from '../../game-clock';
import { TRAIN_SEATS, trainSeatBox } from '../../scenes/train-seats';
import { handPlace } from '../../scenes/training';
import { boxOf, FakeGame } from '../club-entrance/fake-game';
import { BOY_PLAYER, FakeMeeting, meetIn, otherBodies } from '../together/fake-meeting';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

function seats(game: FakeGame): readonly (string | undefined)[] {
  return PASSENGERS.flatMap((picture) => game.pictures(picture)).map((image) => {
    const box = boxOf(image);
    return TRAIN_SEATS.find((seat) => {
      const target = trainSeatBox(seat, game.window.width, game.window.height);
      return Math.abs(box.left + box.width / 2 - target.x - target.width / 2) < 1;
    });
  });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

it('keeps local newcomers outside peer identity and presence while preserving the carried mug', () => {
  vi.spyOn(Math, 'random').mockReturnValue(0.99);
  const meeting = new FakeMeeting();
  meeting.players = [{ ...BOY_PLAYER, x: 0.15, busy: true }];
  meetIn(meeting);
  const clock = new GameClock();
  const game = new FakeGame({ room: 'firstTrain', from: 'varketili', kimonoOn: true, carried: 'mug' }, { clock, size: { width: 800, height: 600 } });
  clock.run(9_000);
  game.run(9_600);
  const beforeHold = game.bodyMiddle().x;
  game.holdButton('right', 800);
  expect(game.bodyMiddle().x - beforeHold, 'NPC seating does not clear held movement').toBeGreaterThan(200);
  const released = game.bodyMiddle().x;
  game.run(200);
  expect(game.bodyMiddle().x, 'releasing movement still stops the player').toBeCloseTo(released);
  for (let ms = 0; ms < 20_000 && (seats(game).length !== 4 || otherBodies(game).length !== 1 || game.pictures(MUG).length !== 1); ms += 20) {
    game.run(20);
  }

  expect([...seats(game)].sort(), 'a busy peer is not a claim on an empty local seat').toEqual([...TRAIN_SEATS]);
  expect(otherBodies(game)).toHaveLength(1);
  expect(game.pictures(MUG), 'NPC occupancy cannot discard a carried item').toHaveLength(1);
  expect(meeting.players).toEqual([{ ...BOY_PLAYER, x: 0.15, busy: true }]);
  expect(meeting.sent.length).toBeGreaterThan(0);
  const carriage = meeting.sent[0]?.place;
  expect(carriage).toMatch(/^[A-Za-z0-9-]{1,32}$/);
  expect(carriage).not.toBe('firstTrain');
  expect(carriage).not.toMatch(/^(ft|ftb|st|stb)-\d+$/);
  for (const sent of meeting.sent) {
    expect(sent.place, 'the retained ride keeps one isolated carriage identity').toBe(carriage);
    expect(sent.character).toEqual({ x: expect.any(Number), pose: 'stand', gender: 'girl', age: 30, kimono: 'white', belt: 'white' });
  }
  expect(meeting.given, 'NPCs do not create high-five messages').toEqual([]);
});

it('rechecks two approaching passengers when the player wins one candidate seat', () => {
  vi.spyOn(Math, 'random').mockReturnValue(0);
  const clock = new GameClock();
  const game = new FakeGame({ room: 'firstTrain', from: 'varketili', kimonoOn: true }, { clock, size: { width: 800, height: 600 } });
  clock.run(9_000);
  game.run(20);
  clock.run(9_000);
  game.run(20);
  game.holdButton('right', 500);
  game.tap(handPlace('seat3', 800, 600));
  game.run(20);
  expect(game.pictures(GIRL_SITTING)).toHaveLength(1);

  for (let ms = 0; ms < 16_000; ms += 20) {
    game.run(20);
    const occupied = seats(game);
    expect(new Set(occupied).size, 'no two NPCs share a seat').toBe(occupied.length);
    expect(occupied, 'a moving target cannot displace the player').not.toContain('seat3');
  }
  expect([...seats(game)].sort()).toEqual(['seat1', 'seat2', 'seat4']);
  expect(game.pictures(GIRL_SITTING)).toHaveLength(1);

  game.tap(handPlace('seat3', 800, 600));
  game.run(20);
  for (let ms = 0; ms < 12_000 && seats(game).length !== 4; ms += 20) game.run(20);
  expect([...seats(game)].sort(), 'the waiting passenger can use the released seat').toEqual([...TRAIN_SEATS]);
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BOY, BOY_MOVING_FRONT, BOY_MOVING_SIDE, BOY_SITTING, GIRL, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE, GIRL_SITTING, PASSENGERS, TRAIN_DOORS_OPEN } from '../../assets';
import type { Character } from '../../character';
import { GameClock } from '../../game-clock';
import type { TrainName } from '../../metro';
import { roomScale } from '../../scenes/room-geometry';
import { TRAIN_SEATS, type TrainSeat, trainSeatBox } from '../../scenes/train-seats';
import { handPlace, type RoomName } from '../../scenes/training';
import { boxOf, FakeGame, type Shown } from '../club-entrance/fake-game';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const FRAME_MS = 20;
const LEG_MS = 9_000;
const OPPORTUNITY_MS = 10_000;
const WAIT_MS = 20_000;
const SIZE = { width: 800, height: 600 };
const TRAINS = [
  { train: 'firstTrain', from: 'varketili' },
  { train: 'secondTrain', from: 'stationSquare2' },
  { train: 'firstTrainBack', from: 'stationSquare' },
  { train: 'secondTrainBack', from: 'technicalUniversity' },
] as const;

type Ride = {
  readonly game: FakeGame;
  readonly clock: GameClock;
  readonly initialImages: ReadonlySet<Shown>;
};

function openRide(train: TrainName = 'firstTrain', from: RoomName = 'varketili', player: Partial<Character> = {}): Ride {
  const clock = new GameClock();
  const game = new FakeGame({ room: train, from, kimonoOn: true, carried: 'mug' }, { clock, size: SIZE, player: { age: 50, ...player } });
  return { game, clock, initialImages: new Set(game.shown().filter(({ kind }) => kind === 'image')) };
}

function seated(game: FakeGame): readonly Shown[] {
  return PASSENGERS.flatMap((picture) => game.pictures(picture));
}

function middle(image: Shown): number {
  const box = boxOf(image);
  return box.left + box.width / 2;
}

function seatAt(game: FakeGame, image: Shown): TrainSeat | undefined {
  return TRAIN_SEATS.find((seat) => {
    const box = trainSeatBox(seat, game.window.width, game.window.height);
    return Math.abs(middle(image) - box.x - box.width / 2) < 1;
  });
}

function newImages({ game, initialImages }: Ride): readonly Shown[] {
  return game.shown().filter((image) => image.kind === 'image' && !initialImages.has(image));
}

function observeStop({ game, clock }: Ride, jumpMs = LEG_MS): void {
  clock.run(jumpMs);
  game.run(FRAME_MS);
  expect(game.pictures(TRAIN_DOORS_OPEN), 'the observed stop has open doors').toHaveLength(1);
}

function entrant(ride: Ride): Shown {
  expect(newImages(ride), 'one visible newcomer, not another initial seated passenger').toHaveLength(1);
  return newImages(ride)[0] ?? expect.fail('no newcomer');
}

function untilSeated(game: FakeGame, count: number): void {
  for (let ms = 0; ms < WAIT_MS && seated(game).length !== count; ms += FRAME_MS) {
    game.run(FRAME_MS);
  }
  expect(seated(game), 'newcomers eventually occupy the available seats').toHaveLength(count);
}

function tapSeat(game: FakeGame, seat: TrainSeat): void {
  game.tap(handPlace(seat, game.window.width, game.window.height));
  game.run(FRAME_MS);
}

function playerMiddle(game: FakeGame): number {
  return middle([GIRL, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE, BOY, BOY_MOVING_FRONT, BOY_MOVING_SIDE].flatMap((picture) => game.pictures(picture))[0] ?? expect.fail('no standing player'));
}

function walkToSeat(game: FakeGame, seat: TrainSeat): number {
  const goal = handPlace(seat, game.window.width, game.window.height).x;
  let ms = 0;
  for (; ms < 6_000 && Math.abs(playerMiddle(game) - goal) > 50; ms += 50) {
    game.holdButton(goal < playerMiddle(game) ? 'left' : 'right', 50, 10);
  }
  const hand = handPlace(seat, game.window.width, game.window.height);
  expect(game.shown().some((shown) => shown.kind === 'circle' && shown.interactive && Math.hypot(shown.x - hand.x, shown.y - hand.y) < 1), 'the free seat is still usable').toBe(true);
  return ms;
}

beforeEach(() => {
  vi.spyOn(Math, 'random').mockReturnValue(0.99);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('metro boarding', () => {
  it.each(TRAINS)('AC1 admits one newcomer through open doors on $train', ({ train, from }) => {
    const ride = openRide(train, from);
    expect(seated(ride.game)).toHaveLength(3);
    ride.clock.run(LEG_MS - FRAME_MS);
    ride.game.run(FRAME_MS);
    expect(newImages(ride), 'no entry between stations').toHaveLength(0);

    observeStop(ride, FRAME_MS);

    const person = entrant(ride);
    expect(Math.abs(middle(person) - SIZE.width / 2), 'entry starts within the doorway').toBeLessThan(85);
    expect(person.interactive, 'the passenger must not capture a tap').toBe(false);
    expect(seated(ride.game), 'entry is not instant seating').toHaveLength(3);
  });

  it('AC1 admits only one observed arrival after skipping closed stops', () => {
    const ride = openRide();
    ride.clock.run(42_000);
    ride.game.run(FRAME_MS);
    expect(ride.game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(0);
    expect(newImages(ride), 'closed skipped stops cannot create a crowd').toHaveLength(0);

    observeStop(ride, 3_000);
    entrant(ride);
    ride.game.run(200);
    expect(newImages(ride), 'repeated open frames cannot admit another person').toHaveLength(1);
  });

  it('AC2 walks through intermediate positions before taking a seat', () => {
    const ride = openRide();
    observeStop(ride);
    const first = entrant(ride);
    const walkingKey = first.key;
    const positions = new Set<number>();
    for (let ms = 0; ms < WAIT_MS && seated(ride.game).length === 3; ms += FRAME_MS) {
      for (const image of newImages(ride)) positions.add(Math.round(middle(image)));
      ride.game.run(FRAME_MS);
    }

    expect(positions.size, 'a walk has more than a start and an end').toBeGreaterThanOrEqual(3);
    expect(seated(ride.game)).toHaveLength(4);
    const arrival = seated(ride.game).find((image) => seatAt(ride.game, image) === 'seat1');
    expect(arrival, 'the newcomer sits on the only free seat').toBeDefined();
    expect(arrival?.key, 'walking and seated poses differ').not.toBe(walkingKey);
  });

  it('AC2 finishes the visible walk even when the doors close', () => {
    const ride = openRide();
    observeStop(ride);
    entrant(ride);
    ride.clock.run(6_000);
    ride.game.run(FRAME_MS);
    expect(ride.game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(0);

    untilSeated(ride.game, 4);
    expect(seated(ride.game).map((image) => seatAt(ride.game, image)).sort()).toEqual([...TRAIN_SEATS]);
  });

  it('AC3 lets the player take the candidate seat and the waiting passenger use it after get-up', () => {
    const ride = openRide();
    observeStop(ride);
    entrant(ride);
    walkToSeat(ride.game, 'seat1');
    tapSeat(ride.game, 'seat1');
    ride.game.run(OPPORTUNITY_MS);

    expect(ride.game.pictures(GIRL_SITTING)).toHaveLength(1);
    expect(seated(ride.game), 'a seated player keeps the last seat').toHaveLength(3);
    expect(seated(ride.game).some((image) => seatAt(ride.game, image) === 'seat1')).toBe(false);

    tapSeat(ride.game, 'seat1');
    untilSeated(ride.game, 4);
    expect(seated(ride.game).filter((image) => seatAt(ride.game, image) === 'seat1')).toHaveLength(1);
  });

  it('AC3 refuses to displace a player seated before the stop', () => {
    vi.mocked(Math.random).mockReturnValue(0);
    const ride = openRide();
    walkToSeat(ride.game, 'seat3');
    tapSeat(ride.game, 'seat3');
    observeStop(ride);

    untilSeated(ride.game, 3);
    expect(ride.game.pictures(GIRL_SITTING)).toHaveLength(1);
    expect(seatAt(ride.game, ride.game.pictures(GIRL_SITTING)[0] ?? expect.fail('player lost the seat'))).toBe('seat3');
    expect(seated(ride.game).map((image) => seatAt(ride.game, image)).sort()).toEqual(['seat1', 'seat2', 'seat4']);
  });

  it('AC4 gives the slowest player time to reach each initially free seat', () => {
    const draws: Readonly<Record<TrainSeat, readonly number[]>> = {
      seat1: [0.99, 0.99, 0.99], seat2: [0.99, 0.99, 0], seat3: [0.99, 0, 0], seat4: [0, 0, 0],
    };
    for (const seat of TRAIN_SEATS) {
      const sequence = [0.99, 0.99, 0.99, 0.99, ...draws[seat]];
      vi.mocked(Math.random).mockImplementation(() => sequence.shift() ?? 0.99);
      const ride = openRide('firstTrain', 'varketili', { gender: 'boy', age: 50 });
      expect(seated(ride.game)).toHaveLength(3);
      expect(seated(ride.game).some((image) => seatAt(ride.game, image) === seat)).toBe(false);
      observeStop(ride);
      entrant(ride);
      walkToSeat(ride.game, seat);
      tapSeat(ride.game, seat);
      expect(ride.game.pictures(BOY_SITTING)).toHaveLength(1);
      expect(seated(ride.game)).toHaveLength(3);
      tapSeat(ride.game, seat);

      untilSeated(ride.game, 4);
    }
  });

  it('AC4 does not shorten the real entry window when the seated clock runs faster', () => {
    vi.mocked(Math.random).mockReturnValue(0);
    const ride = openRide();
    const walkedMs = walkToSeat(ride.game, 'seat3');
    tapSeat(ride.game, 'seat3');
    observeStop(ride);
    entrant(ride);
    ride.game.run(OPPORTUNITY_MS - walkedMs - 3 * FRAME_MS);
    expect(seated(ride.game), 'less than ten real scene seconds since entry').toHaveLength(2);

    untilSeated(ride.game, 3);
    expect(seated(ride.game).some((image) => seatAt(ride.game, image) === 'seat3')).toBe(false);
  });

  it('AC6 fills spare seats once and remains bounded at an open terminal', () => {
    vi.mocked(Math.random).mockReturnValue(0);
    const ride = openRide();
    observeStop(ride);
    untilSeated(ride.game, 3);
    observeStop(ride, 63_000);
    untilSeated(ride.game, 4);
    const occupants = seated(ride.game).map((image) => [image.key, seatAt(ride.game, image)]);

    ride.game.run(60_000, 100);
    expect(seated(ride.game).map((image) => [image.key, seatAt(ride.game, image)])).toEqual(occupants);
    expect(new Set(seated(ride.game).map((image) => seatAt(ride.game, image))).size).toBe(4);
    expect(newImages(ride)).toHaveLength(2);
  });

  it('AC6 refuses boarding when full and admits a passenger at the next stop after get-up', () => {
    const ride = openRide();
    walkToSeat(ride.game, 'seat1');
    tapSeat(ride.game, 'seat1');
    const fullImages = new Set(ride.game.shown().filter(({ kind }) => kind === 'image'));
    observeStop(ride);
    ride.game.run(1_000);
    expect(newImages({ ...ride, initialImages: fullImages }), 'a full carriage refuses a newcomer').toHaveLength(0);
    expect(seated(ride.game)).toHaveLength(3);
    expect(ride.game.pictures(GIRL_SITTING)).toHaveLength(1);
    tapSeat(ride.game, 'seat1');
    observeStop(ride);

    untilSeated(ride.game, 4);
    expect(new Set(seated(ride.game).map((image) => seatAt(ride.game, image))).size).toBe(4);
  });

  it('AC8 preserves an in-flight passenger and its progress across resize', () => {
    const ride = openRide();
    observeStop(ride);
    const person = entrant(ride);
    ride.game.run(400);
    const before = (middle(person) - SIZE.width / 2) / roomScale(SIZE.width, SIZE.height);
    const rotated = { width: 820, height: 1180 };
    ride.game.resize(rotated);

    const resized = entrant(ride);
    expect(resized.key, 'resize preserves passenger identity and pose').toBe(person.key);
    expect((middle(resized) - rotated.width / 2) / roomScale(rotated.width, rotated.height)).toBeCloseTo(before, 1);
    untilSeated(ride.game, 4);
    expect(newImages(ride)).toHaveLength(1);
  });

  it('AC8 discards boarding work when leaving and entering another train scene', () => {
    const ride = openRide();
    observeStop(ride);
    const old = entrant(ride);
    ride.game.tap(handPlace('trainDoor', SIZE.width, SIZE.height));
    ride.game.run(1_000);
    expect(ride.game.room).toBe('samgori');
    const oldPosition = { x: old.x, y: old.y };
    ride.game.resize({ width: 820, height: 1180 });
    ride.game.resize(SIZE);
    for (let ms = 0; ms < 6_000 && Math.abs(playerMiddle(ride.game) - SIZE.width / 2) > 50; ms += 50) {
      ride.game.holdButton('right', 50, 10);
    }
    ride.game.tap(handPlace('trainDoor', SIZE.width, SIZE.height));
    ride.game.run(1_000);
    expect(ride.game.room).toBe('firstTrain');
    expect(seated(ride.game)).toHaveLength(3);
    const next: Ride = { ...ride, initialImages: new Set(ride.game.shown().filter(({ kind }) => kind === 'image')) };
    observeStop(next);
    entrant(next);
    untilSeated(next.game, 4);

    expect(next.game.shown()).not.toContain(old);
    expect({ x: old.x, y: old.y }).toEqual(oldPosition);
    expect(newImages(next)).toHaveLength(1);
  });
});

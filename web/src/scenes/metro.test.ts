import { CLUB_DOOR, CLUB_DOOR_OPEN, BOY, BOY_MOVING_FRONT, BOY_MOVING_SIDE, BOY_SITTING, GIRL, GIRL_MOVING_FRONT, GIRL_MOVING_SIDE, GIRL_SITTING, PASSENGERS, TRAIN_DOORS_OPEN, MUG, SIGHTS, CITY_SCENERY_BACKDROP, CITY_WALLPAPER, METRO_FLOOR, METRO_WALLPAPER, STREET_FLOOR, TRAIN_FLOOR, TRAIN_WALLPAPER, GIRL_GI_MOVING_SIDE, STAR, APPLE, HOUSE_DOOR, PET_DOG_SITTING } from '../assets';
import { FakeRunGame, stubEnglishStorage } from '../test-support/run-game';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { type Character } from '../character';
import { GameClock, MINUTE_MS as CLOCK_MINUTE_MS } from '../game-clock';
import { type TrainName, type CityStation, isTrainOpen, trainRide, WAY_STATIONS, CITY_STATIONS, type WayStation, type Station, trainStations } from '../metro';
import { roomScale } from './room-geometry';
import { TRAIN_SEATS, type TrainSeat, trainSeatBox } from './train-seats';
import { handPlace, type RoomName, TrainingScene, buttonLayout } from './training';
import { boxOf, FakeGame, type Shown, portalBox, portalCenter, goThrough, clockAtMinute, DOOR_TIME_MS, goThroughTrainDoors, isHandAt, jump, jumpToMinute, LEG_MS, MINUTE_MS, tapHand, walkTo, words, type End, expectDoorOnlyInFront, expectPicture, EVERY_WINDOW, FLOOR_TOP, type Picture, ROOM_HEIGHT, TOLERANCE, sceneAsset, expectStreetBackdrop, IPAD_LANDSCAPE, expectHand, type Box } from '../test-support/fake-game';
import { isCombatButton } from '../test-support/combat-buttons';
import { BOY_PLAYER, FakeMeeting, meetIn, otherBodies, otherBody, otherHands } from '../test-support/meet-server';
import { FakeKeyboardGame } from '../test-support/scene-helpers';
import { TEXTS } from '../texts';
import { CHARACTER_SETUP_SCENE_KEY, TRAINING_SCENE_KEY, SCHOOL_GOAL_SCENE_KEY } from './scene-keys';
import { onNotice, type Notice } from '../notices';
import { clockAt } from '../test-support/native-hud';
import { type Inventory } from '../inventory';
import { openCombinedGame, type Node } from '../test-support/combined-game';
import { metroPictures, isMetroRoom } from './metro-rooms';

const sceneRuntime = ({ scene: undefined as unknown, scenes: [] as object[] });
vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class { constructor(_config?: unknown) { sceneRuntime.scene = this; sceneRuntime.scenes.push(this); } },
}));



type Portal = 'leftDoor' | 'door' | 'school' | 'restaurant';
type Handler = (...args: unknown[]) => void;

function portal(game: FakeGame, part: Portal, homeStop: Station = 'varketili'): Shown {
  const room = game.room;
  if (room !== undefined && isMetroRoom(room)) {
    const asset = metroPictures(room, homeStop).find((picture) => picture.part === part)?.asset;
    expect(asset, `${room}: ${part} has a scene picture`).toBeDefined();
    if (asset !== undefined) {
      const shown = (asset.key === CLUB_DOOR.key ? [asset, CLUB_DOOR_OPEN] : [asset]).flatMap((picture) => game.pictures(picture));
      if (asset.key === CLUB_DOOR.key) expect(shown, `${room}: ${part} has exactly one drawn club portal in its current state`).toHaveLength(1);
      return shown[0] ?? expect.fail(`${room}: ${part} has no drawn picture`);
    }
  }
  const doors = game.shown().filter(({ kind, interactive }) => kind === 'image' && interactive).sort((a, b) => a.x - b.x);
  return (part === 'leftDoor' ? doors[0] : doors.at(-1)) ?? expect.fail(`${room}: no ${part}`);
}

function portalHand(game: FakeGame, image: Shown): Shown | undefined {
  const box = boxOf(image);
  const controls = Object.values(buttonLayout(game.window.width, game.window.height));
  return game.shown().find(({ kind, interactive, x, y, name }) => kind === 'circle' && interactive && !isCombatButton({ name })
    && x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height
    && controls.every((control) => Math.hypot(x - control.x, y - control.y) > 1));
}

function approach(game: FakeGame, part: Portal, homeStop?: Station): Shown {
  for (let frame = 0; frame < 1_200; frame += 1) {
    const image = portal(game, part, homeStop);
    const hand = portalHand(game, image);
    if (hand !== undefined && hand.x >= 0 && hand.x <= game.window.width) return hand;
    const box = boxOf(image);
    game.holdButton(box.left + box.width / 2 < game.bodyMiddle().x ? 'left' : 'right', 50, 50);
  }
  return expect.fail(`${game.room}: cannot reach ${part} through held movement`);
}

function travel(game: FakeGame, part: Portal, destination: RoomName, homeStop?: Station): void {
  const hand = approach(game, part, homeStop);
  game.tap(hand);
  game.run(1_000, 50);
  expect(game.room, `${part} destination`).toBe(destination);
}

function inputsIn(): { readonly key: (code: string, type: 'keydown' | 'keyup', tagName?: string) => void; readonly blur: () => void; readonly starts: string[] } {
  const handlers = new Map<string, Handler[]>();
  const starts: string[] = [];
  const emitter = {
    on: (event: string, handler: Handler) => { handlers.set(event, [...(handlers.get(event) ?? []), handler]); return emitter; },
    off: (event: string, handler: Handler) => { handlers.set(event, (handlers.get(event) ?? []).filter((known) => known !== handler)); return emitter; },
  };
  const create = TrainingScene.prototype.create;
  vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, data) {
    Object.assign(this.input, { keyboard: emitter });
    Object.assign(this, { game: { events: emitter } });
    const launch = this.scene.launch.bind(this.scene);
    Object.assign(this.scene, {
      start: (key: string) => starts.push(key),
      launch: (key: string, data?: object) => {
        if (key !== SCHOOL_GOAL_SCENE_KEY) starts.push(key);
        return launch(key, data);
      },
    });
    this.init(data);
    create.call(this, data);
  });
  return {
    starts,
    key: (code, type, tagName = 'BODY') => {
      const event = { code, key: code === 'Space' ? ' ' : code, type, repeat: false, target: { tagName }, preventDefault: () => undefined };
      for (const handler of handlers.get(type) ?? []) handler(event);
    },
    blur: () => { for (const handler of handlers.get('blur') ?? []) handler(); },
  };
}



const ROSTERS = [
  { station: 'samgori', ids: ['bukhanka', 'chernops'] },
  { station: 'aragveli300', ids: ['bellops'] },
  { station: 'libertySquare', ids: ['tatushka'] },
] as const;

function dogs(game: FakeGame): readonly Shown[] {
  return game.shown().filter(({ kind, key }) => kind === 'image' && key.includes('street-dog'));
}

function expectRoster(game: FakeGame, ids: readonly string[]): readonly Shown[] {
  const shown = dogs(game);
  expect(shown, `${game.room}: exactly the station's street dogs`).toHaveLength(ids.length);
  for (const id of ids) {
    expect(shown.filter(({ key }) => key.includes(id)), `${game.room}: ${id}`).toHaveLength(1);
  }
  for (const dog of shown) {
    expect(dog.interactive, 'ambient dogs must not take a touch').toBe(false);
    expect(dog.displayWidth, 'loaded dog artwork has a width').toBeGreaterThan(0);
    expect(dog.displayHeight, 'loaded dog artwork has a height').toBeGreaterThan(0);
  }
  return shown;
}

function expectBounded(game: FakeGame): void {
  for (const dog of dogs(game)) {
    const box = boxOf(dog);
    expect(Number.isFinite(box.left) && Number.isFinite(box.top), 'finite dog position').toBe(true);
    expect(box.left, 'whole dog inside left edge').toBeGreaterThanOrEqual(-0.5);
    expect(box.left + box.width, 'whole dog inside right edge').toBeLessThanOrEqual(game.window.width + 0.5);
  }
}

describe('boarding', () => {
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
  game.tap(game.handAt(seat));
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
  // the hand of the seat, also where it moved off the attack and defense buttons
  const hand = game.handAt(seat);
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
});

describe('boarding-boundaries', () => {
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
  game.tap(game.handAt('seat3'));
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

  game.tap(game.handAt('seat3'));
  game.run(20);
  for (let ms = 0; ms < 12_000 && seats(game).length !== 4; ms += 20) game.run(20);
  expect([...seats(game)].sort(), 'the waiting passenger can use the released seat').toEqual([...TRAIN_SEATS]);
});
});

describe('routes', () => {
const STATIONS = [
  'varketili', 'samgori', 'isani', 'aragveli300', 'avlabari',
  'libertySquare', 'rustaveli', 'marjanishvili', 'stationSquare', 'tsereteli',
] as const satisfies readonly CityStation[];
const DOOR_MS = 1_000;
const FRAME_MS = 20;

let images: { readonly key: string; readonly image: Pick<Shown, 'x' | 'y' | 'originX' | 'originY' | 'displayWidth' | 'displayHeight' | 'visible'> }[] = [];
let viewport = { width: 0, height: 0 };

beforeEach(() => {
  const create = TrainingScene.prototype.create;
  vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, ...args) {
    images = [];
    viewport = { width: this.scale.width, height: this.scale.height };
    const image = this.add.image.bind(this.add);
    vi.spyOn(this.add, 'image').mockImplementation((...parameters) => {
      const drawing = image(...parameters);
      const key = parameters[2];
      if (typeof key === 'string') images.push({ key, image: drawing });
      return drawing;
    });
    create.apply(this, args);
  });
});

function approachByKey(game: FakeKeyboardGame, part: 'leftDoor' | 'door'): void {
  const aperture = () => portalBox(game.room, part, images.filter(({ image }) => image.visible).map(({ image, key }) => ({
    kind: 'image' as const, key, x: image.x, y: image.y, originX: image.originX, originY: image.originY,
    displayWidth: image.displayWidth, displayHeight: image.displayHeight,
  }))) ?? expect.fail(`${game.room}: the keyboard target must have a drawn aperture`);
  const direction = portalCenter(aperture()).x < game.middleX() ? 'ArrowLeft' : 'ArrowRight';
  game.keyDown(direction);
  for (let elapsed = 0; elapsed < 20_000 && Math.abs(game.middleX() - portalCenter(aperture()).x) > 20; elapsed += FRAME_MS) {
    game.run(FRAME_MS);
  }
  game.keyUp(direction);
  expect(Math.abs(game.middleX() - portalCenter(aperture()).x), 'arrows reach the current drawn aperture').toBeLessThanOrEqual(20);
}

afterEach(() => vi.restoreAllMocks());

describe('TECH-154 opposite-direction streets', () => {
  it.each(STATIONS)('returns left through %s after going right to its landmark', (station) => {
    const game = new FakeGame({ room: station, from: station === 'tsereteli' ? 'secondTrain' : 'firstTrain' }, {
      player: { homeStop: station === 'varketili' ? 'isani' : 'varketili' },
    });
    goThrough(game, 'left', `${station}Street`);
    goThrough(game, 'right', `${station}Sight`);
    goThrough(game, 'left', `${station}Street`);
    goThrough(game, 'left', station);
    expect(game.opened, station).toEqual([`${station}Street`, `${station}Sight`, `${station}Street`, station]);
  });

  it('opens the left return exactly once after repeated near taps but not from afar', () => {
    for (const station of STATIONS) {
      const game = new FakeGame({ room: `${station}Sight`, from: `${station}Street` });
      game.retreat('left');
      game.tapDoor('left');
      game.run(DOOR_MS);
      expect(game.room, `${station}: distant left tap`).toBe(`${station}Sight`);
      game.approach('left');
      for (let tap = 0; tap < 3; tap += 1) {
        game.tapDoor('left');
        game.run(100);
      }
      for (let elapsed = 0; elapsed < DOOR_MS && game.room !== `${station}Street`; elapsed += FRAME_MS) game.run(FRAME_MS);
      expect(game.opened, `${station}: one intentional left return`).toEqual([`${station}Street`]);
      game.run(DOOR_MS);
      expect(game.room).toBe(`${station}Street`);
      expect(game.opened).toEqual([`${station}Street`]);
    }
  });

  it('arrives beside the matching passage without a return hand or automatic bounce for children and adults', () => {
    for (const age of [8, 30]) {
      const game = new FakeGame({ room: 'samgoriStreet', from: 'samgori' }, { player: { age } });
      goThrough(game, 'right', 'samgoriSight');
      const leftPassage = game.doorAt('left');
      const actorLeft = game.bodyMiddle().x - 0.3 * game.body().displayWidth;
      expect(actorLeft, `age ${age}: arrival beside the left passage`).toBeGreaterThan(leftPassage.left + leftPassage.width);
      expect(actorLeft - leftPassage.left - leftPassage.width, 'arrival stays near its matching passage').toBeLessThan(leftPassage.width);
      expect(game.isHandShown('left')).toBe(false);
      game.run(DOOR_MS);
      expect(game.room).toBe('samgoriSight');
      goThrough(game, 'left', 'samgoriStreet');
      const rightPassage = game.doorAt('right');
      const actorRight = game.bodyMiddle().x + 0.3 * game.body().displayWidth;
      expect(actorRight, `age ${age}: reverse arrival beside the right passage`).toBeLessThan(rightPassage.left);
      expect(rightPassage.left - actorRight, 'reverse arrival stays near its matching passage').toBeLessThan(rightPassage.width);
      expect(game.isHandShown('right')).toBe(false);
      game.run(DOOR_MS);
      expect(game.opened).toEqual(['samgoriSight', 'samgoriStreet']);
    }
  });

  it('uses arrows and space to go right then left while the landmark right edge stays a street end', () => {
    const game = new FakeKeyboardGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    approachByKey(game, 'door');
    game.tapKey('Space');
    for (let elapsed = 0; elapsed < DOOR_MS && game.room !== 'samgoriSight'; elapsed += FRAME_MS) game.run(FRAME_MS);
    expect(game.room).toBe('samgoriSight');
    game.holdKey('ArrowRight', 10_000);
    game.tap({ x: viewport.width - 1, y: viewport.height * 0.7 });
    game.tapKey('Space');
    game.run(DOOR_MS);
    expect(game.room, 'right is a street end, not a same-direction return').toBe('samgoriSight');
    approachByKey(game, 'leftDoor');
    game.tapKey('Space');
    for (let elapsed = 0; elapsed < DOOR_MS && game.room !== 'samgoriStreet'; elapsed += FRAME_MS) game.run(FRAME_MS);
    expect(game.room).toBe('samgoriStreet');
    approachByKey(game, 'leftDoor');
    game.tapKey('Space');
    for (let elapsed = 0; elapsed < DOOR_MS && game.room !== 'samgori'; elapsed += FRAME_MS) game.run(FRAME_MS);
    expect(game.opened).toEqual(['samgoriSight', 'samgoriStreet', 'samgori']);
  });

  it('ignores text-field space then accepts one held-space return at the left passage', () => {
    const game = new FakeKeyboardGame({ room: 'samgoriSight', from: 'samgoriStreet' }, 8);
    approachByKey(game, 'leftDoor');
    game.tapKey('Space', { tagName: 'INPUT' });
    game.run(DOOR_MS);
    expect(game.room, 'typing cannot activate the return').toBe('samgoriSight');
    game.keyDown('Space');
    for (let elapsed = 0; elapsed < DOOR_MS && game.room !== 'samgoriStreet'; elapsed += FRAME_MS) {
      game.repeatKey('Space');
      game.run(FRAME_MS);
    }
    expect(game.opened).toEqual(['samgoriStreet'] satisfies readonly RoomName[]);
    game.run(DOOR_MS);
    game.keyUp('Space');
    expect(game.opened).toEqual(['samgoriStreet']);
  });
});
});

describe('boarding', () => {
describe('a ride from a station on the way', () => {
  it('goes to the rest of the stations in order, one in three minutes (TECH-129 stops AC6)', () => {
    const stations = ['libertySquare', 'rustaveli', 'marjanishvili', 'stationSquare'] as const;
    stations.forEach((station, index) => {
      const next = stations[index + 1];
      const ms = (3 * index + 1) * CLOCK_MINUTE_MS;
      expect(trainRide(ms, 'firstTrain', 'libertySquare'), `${station}`).toEqual({ station, next, arrived: next === undefined });
      expect(isTrainOpen(ms, 'firstTrain', 'libertySquare'), `${station}: open doors`).toBe(index > 0);
    });
    expect(trainRide(4 * CLOCK_MINUTE_MS, 'secondTrain', 'tsereteli')).toEqual({ station: 'technicalUniversity', next: undefined, arrived: true });
  });

  it('starts in a train of the full ten minutes, and the player gets off at the next station (TECH-129 stops AC6)', () => {
    for (const { room, from, train, next } of [
      { room: 'avlabari', from: 'avlabariStreet', train: 'firstTrain', next: 'libertySquare' },
      { room: 'tsereteli', from: 'tsereteliStreet', train: 'secondTrain', next: 'technicalUniversity' },
    ] as const) {
      const clock = clockAtMinute(1);
      const game = new FakeGame({ room, from }, { clock });
      goThroughTrainDoors(game, train);
      jump(game, clock, LEG_MS + MINUTE_MS);
      expect(words(game), `${train} from ${room}: the sign`).toContain(TEXTS.ka.stations[next]);
      goThroughTrainDoors(game, next);
    }
  });

  it('starts only while a train stands there (TECH-129 stops AC6)', () => {
    const clock = clockAtMinute(8.5);
    const game = new FakeGame({ room: 'isani', from: 'isaniStreet' }, { clock });
    walkTo(game, 'trainDoor');
    expect(isHandAt(game, 'trainDoor'), 'the hand without a train').toBe(false);
    tapHand(game, 'trainDoor');
    game.run(DOOR_TIME_MS);
    expect(game.opened, 'places opened without a train').toEqual([]);

    jumpToMinute(game, clock, 0.5);
    goThroughTrainDoors(game, 'firstTrain');
  });
});
});

describe('city-streets', () => {
type DoorCase = { readonly room: RoomName; readonly from: RoomName; readonly end: End; readonly to: RoomName };

function expectEachOnlyInFront(doors: readonly DoorCase[]): void {
  for (const { room, from, end, to } of doors) {
    expectDoorOnlyInFront(new FakeGame({ room, from }), end, to);
  }
}

describe('the city over a station on the way', () => {
  it('has two streets, the second one with its sight, and the way back to the platform (TECH-129 stops AC4)', () => {
    const crossStreet = (game: FakeGame, end: End, destination: RoomName): void => {
      const part = end === 'left' ? 'leftDoor' : 'door';
      const direction = end === 'left' ? -1 : 1;
      const frameMs = 100;
      for (let elapsed = 0; elapsed < 5_000 &&
        direction * (game.handAt(part).x - game.bodyMiddle().x) > 160; elapsed += frameMs) {
        game.holdButton(end, frameMs, frameMs);
      }
      goThrough(game, end, destination, false);
    };
    for (const station of WAY_STATIONS) {
      const game = new FakeGame({ room: station, from: station === 'tsereteli' ? 'secondTrain' : 'firstTrain' });
      goThrough(game, 'left', `${station}Street`, false);
      crossStreet(game, 'right', `${station}Sight`);
      expectPicture(game, SIGHTS[station]);
      goThrough(game, 'left', `${station}Street`, false);
      crossStreet(game, 'left', station);
    }
  });

  it('opens its stairs and its corner only in front of them, and once (TECH-129 stops AC4)', () => {
    expectEachOnlyInFront([
      { room: 'samgori', from: 'firstTrain', end: 'left', to: 'samgoriStreet' },
      { room: 'samgoriStreet', from: 'samgori', end: 'right', to: 'samgoriSight' },
      { room: 'samgoriSight', from: 'samgoriStreet', end: 'left', to: 'samgoriStreet' },
      { room: 'samgoriStreet', from: 'samgoriSight', end: 'left', to: 'samgori' },
    ]);
  });
});

describe('the city over Station Square', () => {
  it('is up the stairs of the first platform, and the passage is there after the way back (TECH-129 stops AC5)', () => {
    const game = new FakeGame({ room: 'stationSquare', from: 'firstTrain' });
    goThrough(game, 'left', 'stationSquareStreet');
    goThrough(game, 'right', 'stationSquareSight');
    expectPicture(game, SIGHTS.stationSquare);
    goThrough(game, 'left', 'stationSquareStreet');
    goThrough(game, 'left', 'stationSquare');
    goThrough(game, 'right', 'passage');
    expect(game.opened, 'places on the way').toHaveLength(5);
  });

  it('opens only in front of its stairs, and once (TECH-129 stops AC5)', () => {
    expectEachOnlyInFront([
      { room: 'stationSquare', from: 'passage', end: 'left', to: 'stationSquareStreet' },
      { room: 'stationSquareStreet', from: 'stationSquareSight', end: 'left', to: 'stationSquare' },
    ]);
  });
});
});

describe('new-places', () => {
const SEAM = 2;

type Place = { readonly room: RoomName; readonly from: RoomName; readonly wall: Picture; readonly floor: Picture };

const PLACES: readonly Place[] = [
  ...WAY_STATIONS.map((station) => ({ room: station, from: `${station}Street`, wall: METRO_WALLPAPER, floor: METRO_FLOOR }) as const),
  ...CITY_STATIONS.flatMap(
    (station) =>
      [
        { room: `${station}Street`, from: station, wall: CITY_WALLPAPER, floor: STREET_FLOOR },
        { room: `${station}Sight`, from: `${station}Street`, wall: CITY_SCENERY_BACKDROP, floor: STREET_FLOOR },
      ] as const,
  ),
  { room: 'firstTrainBack', from: 'stationSquare', wall: TRAIN_WALLPAPER, floor: TRAIN_FLOOR },
  { room: 'secondTrainBack', from: 'technicalUniversity', wall: TRAIN_WALLPAPER, floor: TRAIN_FLOOR },
];

function expectFilled(game: FakeGame, { room, wall, floor }: Place): void {
  const { width, height } = game.window;
  const floorTop = (height * FLOOR_TOP) / ROOM_HEIGHT;
  expectStreetBackdrop({ room, size: game.window, pictures: (picture) => game.pictures(picture) });
  const wallTop = wall === TRAIN_WALLPAPER ? floorTop - FLOOR_TOP * Math.min(width / 800, height / ROOM_HEIGHT) : 0;
  if (wallTop > TOLERANCE) {
    expect(game.shown().some(({ kind, colors }) => kind === 'graphics' && colors.includes(0xefe8d6)), `${room}: ceiling above the train wall`).toBe(true);
  }
  for (const { picture, top, bottom, shape } of [
    { picture: sceneAsset(room, 'wallpaper', wall), top: wallTop, bottom: floorTop,
      shape: sceneAsset(room, 'wallpaper', wall).key === 'tbilisi-sky' ? width / floorTop : 800 / 420 },
    { picture: floor, top: floorTop, bottom: height, shape: 800 / 180 },
  ]) {
    const label = `${room} in ${width}x${height}: ${picture.key}`;
    const boxes = game.pictures(picture).map(boxOf).sort((a, b) => a.left - b.left);
    expect(boxes.length, label).toBeGreaterThan(0);
    let right = 0;
    for (const box of boxes) {
      expect(box.width, `${label}: positive tile width`).toBeGreaterThan(0);
      expect(box.left, `${label}: no gap from the left edge or preceding tile`).toBeLessThanOrEqual(right + TOLERANCE);
      right = Math.max(right, box.left + box.width);
      expect(Math.abs(box.top - top), `${label}: top`).toBeLessThanOrEqual(SEAM);
      expect(box.top + box.height, `${label}: bottom`).toBeGreaterThanOrEqual(bottom - TOLERANCE);
      expect(Math.abs(box.height - box.width / shape), `${label}: unstretched tile`).toBeLessThanOrEqual(SEAM);
    }
    expect(right, `${label}: right edge`).toBeGreaterThanOrEqual(width - TOLERANCE);
  }
}

describe('a new place of the metro and the city', () => {
  it('fills the window, with the settings button, and the character walks and jumps (TECH-129 stops AC7)', () => {
    for (const place of PLACES) {
      const { room, from } = place;
      const game = new FakeGame({ room, from });
      expectFilled(game, place);
      const { settings } = buttonLayout(game.window.width, game.window.height);
      const buttons = game.shown().filter(({ kind, interactive, x, y }) => kind === 'circle' && interactive && Math.hypot(x - settings.x, y - settings.y) <= TOLERANCE);
      expect(buttons, `${room}: the settings button`).toHaveLength(1);

      const start = game.bodyMiddle();
      const away = start.x < game.window.width / 2 ? 'right' : 'left';
      game.holdButton(away, 200);
      expect(Math.abs(game.bodyMiddle().x - start.x), `${room}: a walk`).toBeGreaterThan(1);
      game.holdButton('up', 160);
      expect(game.bodyMiddle().y, `${room}: a jump`).toBeLessThan(start.y - 1);
    }
  });

  it('fills every other window, also after it turns (TECH-129 stops AC7)', () => {
    for (const place of PLACES) {
      const game = new FakeGame({ room: place.room, from: place.from });
      for (const size of EVERY_WINDOW) {
        game.resize(size);
        expectFilled(game, place);
      }
    }
  });
});
});

describe('train-doors', () => {
// from the middle of a hand to the middle of a character that it shows to, in the 800x600 room
const HAND_REACH = 75;
// half the train doors, a gap and half a character, with some space
const BESIDE_DOORS = 300;

type Ride = { readonly train: TrainName; readonly from: RoomName; readonly stops: readonly WayStation[] };

const RIDES: readonly Ride[] = [
  { train: 'firstTrain', from: 'varketili', stops: ['samgori', 'isani', 'aragveli300', 'avlabari', 'libertySquare', 'rustaveli', 'marjanishvili'] },
  { train: 'secondTrain', from: 'stationSquare2', stops: ['tsereteli'] },
];

function inTrain({ train, from }: Ride): { readonly game: FakeGame; readonly clock: GameClock } {
  const clock = new GameClock();
  return { game: new FakeGame({ room: train, from, carried: 'mug', kimonoOn: true }, { clock }), clock };
}

describe('the doors of a train', () => {
  it('stand open for two minutes at each station, not at the first one, and for ever at the last (TECH-129 stops AC1)', () => {
    for (const { train, stops } of RIDES) {
      const lastStop = stops.length + 1;
      for (let minute = 0.5; minute < 3 * lastStop + 5; minute += 1) {
        const stop = Math.floor(minute / 3);
        const isOpen = stop >= lastStop || (stop > 0 && minute % 3 < 2);
        expect(isTrainOpen(minute * CLOCK_MINUTE_MS, train), `${train} after ${minute} minutes`).toBe(isOpen);
      }
    }
  });

  it('lead to the platform of the station on the sign, beside the train, with the same clothes and thing (TECH-129 stops AC3)', () => {
    for (const ride of RIDES) {
      ride.stops.forEach((station, index) => {
        const { game, clock } = inTrain(ride);
        jump(game, clock, (index + 1) * LEG_MS + MINUTE_MS);
        expect(words(game), `${ride.train}: the sign`).toContain(TEXTS.ka.stations[station]);
        expectHand(game, 'trainDoor');
        tapHand(game, 'trainDoor');
        game.run(DOOR_TIME_MS);

        expect(game.room, `${ride.train}: behind the doors`).toBe(station);
        expectPicture(game, MUG);
        // the kimono stands in side view
        expectPicture(game, GIRL_GI_MOVING_SIDE);
        const { width, height } = IPAD_LANDSCAPE;
        const away = Math.abs(game.bodyMiddle().x - handPlace('trainDoor', width, height).x) / (height / ROOM_HEIGHT);
        expect(away, `${station}: out of reach of the train doors`).toBeGreaterThan(HAND_REACH);
        expect(away, `${station}: beside the train doors`).toBeLessThan(BESIDE_DOORS);
      });
    }
  });

  it('let out a player who taps just before they close, and not one who taps after (TECH-129 stops AC3)', () => {
    for (const { seconds, opened } of [
      { seconds: 14.9, opened: ['samgori'] },
      { seconds: 15.1, opened: [] },
    ] as const) {
      const { game, clock } = inTrain({ train: 'firstTrain', from: 'varketili', stops: [] });
      jump(game, clock, seconds * 1_000);
      expect(isHandAt(game, 'trainDoor'), `the hand after ${seconds} s`).toBe(opened.length > 0);
      tapHand(game, 'trainDoor');
      jump(game, clock, MINUTE_MS);
      game.run(DOOR_TIME_MS);
      expect(game.opened, `places opened by a tap after ${seconds} s`).toEqual(opened);
    }
  });
});
});

describe('trains-back', () => {
const { stations } = TEXTS.ka;

const FIRST_LINE: readonly Station[] = [
  'varketili',
  'samgori',
  'isani',
  'aragveli300',
  'avlabari',
  'libertySquare',
  'rustaveli',
  'marjanishvili',
  'stationSquare',
];
const SECOND_LINE: readonly Station[] = ['stationSquare', 'tsereteli', 'technicalUniversity'];

function expectSign(room: RoomName, from: RoomName, minute: number, expected: readonly string[]): void {
  const game = new FakeGame({ room, from }, { clock: clockAtMinute(minute) });
  for (const part of expected) {
    expect(words(game), `${room}, minute ${minute}: the sign`).toContain(part);
  }
  expect(words(game).match(/\d+:\d\d/g), `${room}, minute ${minute}: times on the sign`).toHaveLength(1);
}

describe('a train back', () => {
  it('goes the stations of its line in the other order, in the same time (TECH-129 stops AC8)', () => {
    for (const { train, line } of [
      { train: 'firstTrainBack', line: FIRST_LINE },
      { train: 'secondTrainBack', line: SECOND_LINE },
    ] as const) {
      expect(trainStations(train), train).toEqual([...line].reverse());
      const rideMs = 3 * (line.length - 1) * CLOCK_MINUTE_MS;
      expect(trainRide(rideMs - 1, train).arrived, `${train}: just before the end`).toBe(false);
      expect(trainRide(rideMs, train), `${train}: at the end`).toEqual({ station: line[0], next: undefined, arrived: true });
    }
  });

  it('takes the player from Technical University to Station Square and on to Varketili (TECH-129 stops AC8)', () => {
    const clock = clockAtMinute(6);
    const game = new FakeGame({ room: 'technicalUniversity', from: 'universityStreet' }, { clock });
    goThroughTrainDoors(game, 'secondTrainBack');
    jump(game, clock, 2 * LEG_MS + MINUTE_MS);
    goThroughTrainDoors(game, 'stationSquare2');
    goThrough(game, 'left', 'passage');
    goThrough(game, 'left', 'stationSquare');
    jumpToMinute(game, clock, 6);
    goThroughTrainDoors(game, 'firstTrainBack');
    jump(game, clock, 8 * LEG_MS + MINUTE_MS);
    goThroughTrainDoors(game, 'varketili');
  });

  it('lets the player off and on at a station on the way (TECH-129 stops AC8)', () => {
    const clock = new GameClock();
    const game = new FakeGame({ room: 'firstTrainBack', from: 'stationSquare' }, { clock });
    jump(game, clock, LEG_MS + MINUTE_MS);
    expect(words(game), 'the sign at the first stop').toContain(stations.marjanishvili);
    goThroughTrainDoors(game, 'marjanishvili');
    jumpToMinute(game, clock, 6);
    goThroughTrainDoors(game, 'firstTrainBack');
    jump(game, clock, LEG_MS + MINUTE_MS);
    goThroughTrainDoors(game, 'rustaveli');
  });

  it('stands at a platform five minutes after the full ten, and the train that goes on at the full ten (TECH-129 stops AC8)', () => {
    const start = clockAtMinute(1);
    const end = new FakeGame({ room: 'technicalUniversity', from: 'universityStreet' }, { clock: start });
    walkTo(end, 'trainDoor');
    expect(isHandAt(end, 'trainDoor'), 'the hand at the end of the line, minute 1').toBe(false);
    jumpToMinute(end, start, 6);
    expect(isHandAt(end, 'trainDoor'), 'the hand at the end of the line, minute 6').toBe(true);

    for (const { minute, train } of [
      { minute: 1, train: 'firstTrain' },
      { minute: 6, train: 'firstTrainBack' },
    ] as const) {
      goThroughTrainDoors(new FakeGame({ room: 'isani', from: 'isaniStreet' }, { clock: clockAtMinute(minute) }), train);
    }
  });

  it('is on the sign of a platform with its last station and its time, when it is the next one (TECH-129 stops AC8)', () => {
    expectSign('isani', 'isaniStreet', 1, [stations.isani, stations.stationSquare, '8:00']);
    expectSign('isani', 'isaniStreet', 4.5, [stations.isani, stations.varketili, '8:05']);
    expectSign('isani', 'isaniStreet', 6, [stations.isani, stations.varketili, '8:05']);
    expectSign('tsereteli', 'tsereteliStreet', 6, [stations.tsereteli, stations.stationSquare, '8:05']);
    expectSign('tsereteli', 'tsereteliStreet', 9, [stations.tsereteli, stations.technicalUniversity, '8:10']);
    expectSign('stationSquare', 'passage', 1, [stations.stationSquare, '8:05']);
    expectSign('technicalUniversity', 'universityStreet', 1, [stations.technicalUniversity, '8:05']);
  });
});
});

describe('street-controls', () => {
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

describe('street input integration', () => {
  it('keeps controls fixed during travel and uses the actual nearby portal with Space in every language', () => {
    for (const language of ['ka', 'ru', 'uk', 'en']) {
      vi.restoreAllMocks();
      vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? language : null });
      const input = inputsIn();
      const game = new FakeGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true }, { size: { width: 800, height: 600 } });
      const controls = Object.values(buttonLayout(800, 600)).map((point) => {
        const object = game.shown().find(({ kind, interactive, x, y }) => kind === 'circle' && interactive && Math.hypot(x - point.x, y - point.y) < 1);
        return { object: object ?? expect.fail('missing input control'), x: point.x, y: point.y };
      });
      const entrance = portal(game, 'leftDoor');
      const initial = entrance.x;
      input.key('ArrowRight', 'keydown');
      game.run(4_000, 50);
      input.key('ArrowRight', 'keyup');
      expect(entrance.x, `${language}: keyboard moves the world, not the fixed controls`).toBeLessThan(initial - 400);
      for (const { object, x, y } of controls) expect({ x: object.x, y: object.y }).toEqual({ x, y });
      const floor = game.bodyMiddle().y;
      input.key('ArrowUp', 'keydown');
      input.key('ArrowUp', 'keyup');
      game.run(160, 20);
      expect(game.bodyMiddle().y).toBeLessThan(floor);
      game.run(2_000, 50);
      approach(game, 'leftDoor');
      input.key('Space', 'keydown');
      input.key('Space', 'keyup');
      game.run(1_000, 50);
      expect(game.room).toBe('samgori');
      game.tap(buttonLayout(800, 600).settings);
      expect(input.starts).toEqual([CHARACTER_SETUP_SCENE_KEY]);
    }
  });

  it('ends a scrolled walk on blur and ignores arrows and Space in text fields', () => {
    const input = inputsIn();
    const game = new FakeGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true }, { size: { width: 800, height: 600 } });
    const entrance = portal(game, 'leftDoor');
    const initial = entrance.x;
    input.key('ArrowRight', 'keydown');
    game.run(4_000, 50);
    expect(entrance.x).toBeLessThan(initial - 400);
    input.blur();
    game.run(20);
    const stopped = { body: game.bodyMiddle().x, anchor: entrance.x };
    game.run(500, 50);
    expect({ body: game.bodyMiddle().x, anchor: entrance.x }).toEqual(stopped);
    approach(game, 'leftDoor');
    const before = { body: game.bodyMiddle().x, anchor: entrance.x };
    for (const tagName of ['INPUT', 'TEXTAREA']) {
      for (const code of ['ArrowLeft', 'ArrowUp', 'Space']) {
        input.key(code, 'keydown', tagName);
        input.key(code, 'keyup', tagName);
      }
      game.run(500, 50);
      expect({ body: game.bodyMiddle().x, anchor: entrance.x }).toEqual(before);
      expect(game.room).toBe('samgoriStreet');
    }
  });
});
});

describe('street-presence', () => {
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
});

describe('street-travel', () => {
afterEach(() => vi.restoreAllMocks());

const STOPS: readonly Station[] = ['varketili', 'samgori', 'isani', 'aragveli300', 'avlabari', 'libertySquare', 'rustaveli', 'marjanishvili', 'stationSquare', 'tsereteli', 'technicalUniversity'];
const notices: Notice[] = [];
onNotice((notice) => { if (notice !== undefined) notices.push(notice); });

describe('travel through actual scrolling street portals', () => {
  it.each(STOPS)('round-trips home stop %s and its city sight', (homeStop) => {
    const game = new FakeGame({ room: 'street', from: 'ground', kimonoOn: true, carried: 'mug' }, { size: { width: 800, height: 600 }, player: { homeStop } });
    const entrance = portal(game, 'door', homeStop);
    const initial = entrance.x;
    game.holdButton('right', 12_000, 100);
    expect(entrance.x, `${homeStop}: the metro remains a real world portal after scrolling`).toBeLessThan(initial - 400);
    travel(game, 'door', homeStop, homeStop);
    travel(game, 'leftDoor', 'street', homeStop);
    expect(game.pictures(MUG)).toHaveLength(1);
    travel(game, 'leftDoor', 'ground', homeStop);
    travel(game, 'leftDoor', 'street', homeStop);
    if (homeStop !== 'technicalUniversity') {
      const city = new FakeGame({ room: `${homeStop}Street`, from: homeStop, kimonoOn: true }, { size: { width: 800, height: 600 }, player: { homeStop: homeStop === 'varketili' ? 'isani' : 'varketili' } });
      travel(city, 'door', `${homeStop}Sight`);
      travel(city, 'leftDoor', `${homeStop}Street`);
      travel(city, 'leftDoor', homeStop);
    }
  });

  it('keeps the reversed club route and restaurant', () => {
    const club = new FakeGame({ room: 'universityStreet', from: 'technicalUniversity', kimonoOn: true, carried: 'mug' }, { clock: clockAt('tuesday', 9), size: { width: 800, height: 600 } });
    travel(club, 'door', 'clubStreet');
    travel(club, 'restaurant', 'mcdonalds');
    travel(club, 'leftDoor', 'clubStreet');
    travel(club, 'leftDoor', 'club');
    club.run(180_000, 100);
    travel(club, 'door', 'clubStreet');
    travel(club, 'door', 'universityStreet');
    travel(club, 'leftDoor', 'technicalUniversity');
    expect(club.pictures(MUG)).toHaveLength(1);
  });

  it('refuses a visible distant entrance after scrolling and accepts repeated nearby taps only once', () => {
    notices.length = 0;
    const game = new FakeGame({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true }, { size: { width: 800, height: 600 } });
    const entrance = portal(game, 'leftDoor');
    const initial = entrance.x;
    game.holdButton('right', 4_000, 50);
    expect(entrance.x).toBeLessThan(initial - 400);
    approach(game, 'leftDoor');
    game.holdButton('right', 450, 50);
    const target = portal(game, 'leftDoor');
    game.tap({ x: target.x + target.displayWidth / 2, y: target.y + target.displayHeight * 0.8 });
    game.run(1_000, 50);
    expect(notices, 'the refusal is explicit, not a missing transition').toContain('comeCloser');
    expect(game.room).toBe('samgoriStreet');
    const hand = approach(game, 'leftDoor');
    for (let tap = 0; tap < 3; tap += 1) game.tap(hand);
    game.run(1_000, 50);
    expect(game.opened).toEqual(['samgori']);
  });

  it('returns from school beside the matching doorway on both scrolled Avlabari streets with the carried item', () => {
    for (const room of ['street', 'avlabariStreet'] as const) {
      const game = new FakeGame({ room, from: room === 'street' ? 'ground' : 'avlabari', outfit: 'schoolUniform', carried: 'mug' }, { size: { width: 800, height: 600 }, player: { homeStop: room === 'street' ? 'avlabari' : 'varketili' } });
      const school = portal(game, 'school', 'avlabari');
      const initial = school.x;
      game.holdButton('right', 12_000, 100);
      expect(school.x, `${room}: school belongs to the scrolling world`).toBeLessThan(initial - 400);
      travel(game, 'school', 'school98', 'avlabari');
      travel(game, 'leftDoor', room);
      const returned = portal(game, 'school', 'avlabari');
      expect(Math.abs(game.bodyMiddle().x - returned.x), 'arrival is beside this facade, not the viewport end').toBeLessThan(returned.displayWidth + game.body().displayWidth);
      expect(portalHand(game, returned), 'arrival clears the doorway reach').toBeUndefined();
      expect(game.pictures(MUG)).toHaveLength(1);
    }
  });

  it('preserves the school return world position across rotation and refuses immediate reentry from beside the door', () => {
    notices.length = 0;
    const game = new FakeGame({ room: 'avlabariStreet', from: 'avlabari', outfit: 'schoolUniform' }, { size: { width: 800, height: 600 } });
    const school = portal(game, 'school');
    const initial = school.x;
    game.holdButton('right', 12_000, 100);
    expect(school.x).toBeLessThan(initial - 400);
    travel(game, 'school', 'school98');
    travel(game, 'leftDoor', 'avlabariStreet');
    const before = game.bodyMiddle().x - portal(game, 'school').x;
    game.resize({ width: 390, height: 844 });
    game.run(20);
    const returned = portal(game, 'school');
    expect((game.bodyMiddle().x - returned.x) / roomScale(390, 844)).toBeCloseTo(before, 2);
    game.tap({ x: returned.x + returned.displayWidth / 2, y: returned.y + returned.displayHeight * 0.8 });
    game.run(1_000, 50);
    expect(notices).toContain('comeCloser');
    expect(game.room).toBe('avlabariStreet');
  });
});
});

describe('street-world', () => {
afterEach(() => vi.restoreAllMocks());

const CITY = ['varketili', 'samgori', 'isani', 'aragveli300', 'avlabari', 'libertySquare', 'rustaveli', 'marjanishvili', 'stationSquare', 'tsereteli'] as const;
const STREETS: readonly RoomName[] = ['street', ...CITY.flatMap((station) => [`${station}Street`, `${station}Sight`] as const), 'universityStreet', 'clubStreet'];

describe('the fixed street world', () => {
  it('reveals both sides of every exterior and stops at finite body-safe ends', () => {
    for (const room of STREETS) {
      const game = new FakeGame({ room, kimonoOn: true }, { size: { width: 800, height: 600 } });
      const anchor = portal(game, room.endsWith('Sight') ? 'leftDoor' : 'door');
      const start = anchor.x;
      game.holdButton('right', 12_000, 100);
      expect(anchor.x, `${room}: scenery follows real travel beyond the opening view`).toBeLessThan(start - 400);
      const right = { anchor: anchor.x, body: game.bodyMiddle().x };
      game.holdButton('right', 1_000, 100);
      expect({ anchor: anchor.x, body: game.bodyMiddle().x }, `${room}: finite right boundary`).toEqual(right);
      expect(game.bodyMiddle().x + 0.3 * game.body().displayWidth).toBeLessThanOrEqual(800.5);
      game.holdButton('left', 12_000, 100);
      expect(anchor.x - right.anchor, `${room}: the left neighborhood is not another room`).toBeGreaterThan(800);
      const left = { anchor: anchor.x, body: game.bodyMiddle().x };
      game.holdButton('left', 1_000, 100);
      expect({ anchor: anchor.x, body: game.bodyMiddle().x }, `${room}: finite left boundary`).toEqual(left);
      expect(game.bodyMiddle().x - 0.3 * game.body().displayWidth).toBeGreaterThanOrEqual(-0.5);
      expect(game.room).toBe(room);
    }
  });

  it('preserves the same world span through extreme views ages long frames and zero-size suspension', () => {
    for (const age of [3, 30, 50]) {
      const game = new FakeGame({ room: 'samgoriStreet', kimonoOn: true }, { size: { width: 800, height: 600 }, player: { age } });
      game.holdButton('left', 120_000, 120_000);
      const left = game.bodyMiddle().x - portal(game, 'door').x;
      game.holdButton('right', 120_000, 120_000);
      const span = game.bodyMiddle().x - portal(game, 'door').x - left;
      expect(span, `age ${age}: travel is wider than the old window`).toBeGreaterThan(2_000);
      for (const size of [{ width: 390, height: 844 }, { width: 844, height: 390 }, { width: 1180, height: 820 }, { width: 820, height: 1180 }, { width: 3840, height: 480 }]) {
        game.resize(size);
        const scale = roomScale(size.width, size.height);
        const before = (game.bodyMiddle().x - portal(game, 'door').x) / scale;
        expect(Number.isFinite(before)).toBe(true);
        expect(before, 'rotation preserves the world end, not a viewport fraction').toBeCloseTo(left + span, 2);
        game.resize({ width: 0, height: 0 });
        game.run(100, 100);
        game.resize(size);
        expect((game.bodyMiddle().x - portal(game, 'door').x) / scale).toBeCloseTo(before, 2);
      }
    }
  });
});
});

describe('review-house-space', () => {
const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const STREET_APPLE = { item: 'apple', sourceId: 'street.apple' } as const;
const PLATE_ONLY: Inventory = { slots: [PLATE, undefined, undefined, undefined], selected: 0 };
const WITH_APPLE: Inventory = { slots: [PLATE, STREET_APPLE, undefined, undefined], selected: 1 };
const FULL: Inventory = { slots: [PLATE, { item: 'mug' }, { item: 'soap' }, { item: 'towel' }], selected: 2 };

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function start(inventory: Inventory) {
  const game = openCombinedGame({ room: 'street', from: 'ground', kimonoOn: true, inventory });
  for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
  game.resize({ width: 800, height: 600 });
  game.start();
  return game;
}

function middle(node: Node): { readonly x: number; readonly y: number } {
  return { x: node.x + (0.5 - node.originX) * node.displayWidth, y: node.y + (0.5 - node.originY) * node.displayHeight };
}

function approach(game: ReturnType<typeof start>, target: Node): void {
  const direction = middle(target).x < middle(game.body()).x ? 'ArrowLeft' : 'ArrowRight';
  game.key(direction);
  for (let elapsed = 0; elapsed < 20_000 && Math.abs(middle(game.body()).x - middle(target).x) > 20; elapsed += 20) game.run(20);
  game.key(direction, 'keyup');
  expect(Math.abs(middle(game.body()).x - middle(target).x), 'real arrows reach the currently drawn target').toBeLessThanOrEqual(20);
}

function worldApple(game: ReturnType<typeof start>): Node {
  const sources = game.shown(TRAINING_SCENE_KEY).filter((node) => node.kind === 'image'
    && node.key.replace(/^room-/, '') === APPLE.key && node.depth !== game.body().depth);
  expect(sources, 'one real independent street source').toHaveLength(1);
  return sources[0] ?? expect.fail('missing real street apple');
}

describe('review house-door keyboard regressions', () => {
  it.each([
    { id: 'B4-before-apple', inventory: PLATE_ONLY, acquire: false, expected: PLATE_ONLY },
    { id: 'B4-after-apple', inventory: PLATE_ONLY, acquire: true, expected: WITH_APPLE },
    { id: 'B4-full-inventory', inventory: FULL, acquire: false, expected: FULL },
  ])('$id Space enters the observed house exactly once without changing inventory', ({ inventory, acquire, expected }) => {
    const game = start(inventory);
    if (acquire) {
      const source = worldApple(game);
      approach(game, source);
      game.tap(middle(source));
      game.run(20);
      expect(game.checkpoint()).toEqual({ slots: [PLATE, STREET_APPLE, null, null], selected: 1 });
      expect(source.visible, 'the acquired source is not duplicated in the world').toBe(false);
    }
    const doors = game.pictures(HOUSE_DOOR.key);
    expect(doors, 'the house drawing is the actual keyboard destination').toHaveLength(1);
    approach(game, doors[0] ?? expect.fail('missing drawn house door'));
    const before = game.checkpoint();
    game.key('Space');
    game.key('Space', 'keyup');
    for (let elapsed = 0; elapsed < 1_500 && !(game.room() === 'ground' && game.transitions.length === 1); elapsed += 20) game.run(20);
    expect(game.checkpoint(), 'all slots and the selected possession survive door use').toEqual(before);
    expect(game.transitions.map(({ data }) => data?.room), 'Space at the real house door must perform exactly one ground-floor transition').toEqual(['ground']);
    expect(game.room()).toBe('ground');
    expect(game.transitions[0]?.data?.inventory, 'door use does not take or return the nearby source').toEqual(expected);
    game.run(1_000);
    expect(game.transitions.map(({ data }) => data?.room), 'no repeated use or automatic return').toEqual(['ground']);
    expect(game.checkpoint()).toEqual(before);
  });

  it('B4-apple-source independently acquires and explicitly returns the real street apple', () => {
    const game = start(PLATE_ONLY);
    const source = worldApple(game);
    approach(game, source);
    game.key('Space');
    game.key('Space', 'keyup');
    game.run(20);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, STREET_APPLE, null, null], selected: 1 });
    expect(source.visible).toBe(false);
    const point = middle(source);
    const hands = game.shown().filter((node) => node.kind === 'circle' && node.interactive
      && Math.hypot(node.x - point.x, node.y - point.y) < 0.5);
    expect(hands, 'the legitimate source hand remains for explicit return').toHaveLength(1);
    game.key('Space');
    game.key('Space', 'keyup');
    game.run(20);
    expect(worldApple(game)).toBe(source);
    expect(game.checkpoint()).toMatchObject({ slots: [PLATE, null, null, null] });
    expect(game.transitions, 'neither explicit apple action opens the house').toEqual([]);
    expect(game.room()).toBe('street');
  });
});
});

describe('review-scenery-layers', () => {
afterEach(() => vi.restoreAllMocks());

const STATIONS = ['varketili', 'samgori', 'isani', 'aragveli300', 'avlabari', 'libertySquare', 'rustaveli', 'marjanishvili', 'stationSquare', 'tsereteli'] as const;

function overlaps(a: Box, b: Box): boolean {
  return Math.min(a.left + a.width, b.left + b.width) > Math.max(a.left, b.left)
    && Math.min(a.top + a.height, b.top + b.height) > Math.max(a.top, b.top);
}

describe('review scenery composition regressions', () => {
  it('B2-frontage-sides renders local frontage beyond both landmark sides without covering the complete sight or return', () => {
    for (const station of STATIONS) {
      const room = `${station}Sight` as const;
      const game = new FakeGame({ room, from: `${station}Street`, kimonoOn: true }, {
        size: { width: 800, height: 600 }, player: { homeStop: station === 'varketili' ? 'isani' : 'varketili' },
      });
      const selected = metroPictures(room, 'varketili');
      const sightAsset = selected.find(({ part }) => part === 'sight')?.asset ?? expect.fail(`${room}: missing sight selection`);
      const sights = game.pictures(sightAsset);
      expect(sights, `${room}: exactly one complete, non-tiled landmark`).toHaveLength(1);
      const sight = sights[0] ?? expect.fail('missing actual landmark drawing');
      expect({ width: sight.displayWidth, height: sight.displayHeight }, 'the complete reference setting is not squeezed').toEqual({ width: 800, height: 420 });
      const frontage = selected.filter(({ part }) => part === 'frontage').flatMap(({ asset }) => game.pictures(asset));
      expect(frontage.length, `${room}: extended sides need actual local frontage, not only sky and boundary walls`).toBeGreaterThan(0);
      for (const drawing of frontage) {
        expect(drawing.interactive, 'decorative frontage never takes input').toBe(false);
        if (overlaps(boxOf(drawing), boxOf(sight))) expect(drawing.depth, 'frontage cannot cover the complete central setting').toBeLessThan(sight.depth);
      }
      game.holdButton('left', 12_000, 100);
      const leftSight = boxOf(sight);
      expect(frontage.some((drawing) => {
        const box = boxOf(drawing);
        return Math.min(box.left + box.width, leftSight.left, 800) > Math.max(0, box.left);
      }), `${room}: left-side frontage is drawn in the explored view`).toBe(true);
      game.holdButton('right', 12_000, 100);
      const rightSight = boxOf(sight);
      expect(frontage.some((drawing) => {
        const box = boxOf(drawing);
        return Math.min(box.left + box.width, 800) > Math.max(0, box.left, rightSight.left + rightSight.width);
      }), `${room}: right-side frontage is drawn in the explored view`).toBe(true);
      expect(game.room).toBe(room);
      const returnFrameMs = 100;
      for (let elapsed = 0; elapsed < 12_000 &&
        game.bodyMiddle().x - game.handAt('leftDoor').x > 160; elapsed += returnFrameMs) {
        game.holdButton('left', returnFrameMs, returnFrameMs);
      }
      game.approach('left');
      game.tapDoor('left');
      for (let elapsed = 0; elapsed < 1_000 && game.room !== `${station}Street`; elapsed += 20) game.run(20);
      expect(game.opened, 'the real left return remains usable exactly once').toEqual([`${station}Street`]);
      expect(game.room).toBe(`${station}Street`);
    }
  });

  it('B3-train-layers keeps selected station architecture behind an overlapping carriage and its visible door layer', () => {
    for (const minute of [1, 3.5, 9.5]) {
      const game = new FakeGame({ room: 'samgori', from: 'samgoriStreet', kimonoOn: true }, { size: { width: 800, height: 600 }, clock: clockAtMinute(minute) });
      const selected = metroPictures('samgori', 'varketili');
      const trainAsset = selected.find(({ part }) => part === 'train')?.asset ?? expect.fail('missing selected carriage');
      const trains = game.pictures(trainAsset);
      expect(trains, `minute ${minute}: an actual visible carriage`).toHaveLength(1);
      const train = trains[0] ?? expect.fail('missing drawn carriage');
      const architecture = selected.filter(({ part }) => part === 'architecture').flatMap(({ asset }) => game.pictures(asset));
      expect(architecture.length, 'retain real station architecture instead of deleting its cues').toBeGreaterThan(0);
      const order = game.shown();
      for (const { asset } of selected.filter(({ part }) => part === 'trainDoor')) {
        for (const door of game.pictures(asset)) {
          expect(overlaps(boxOf(door), boxOf(train)), 'the visible door layer stays attached to its actual carriage').toBe(true);
          expect(order.indexOf(door), 'a separate visible door belongs in front of its carriage').toBeGreaterThan(order.indexOf(train));
        }
      }
      const blockers = architecture.filter((drawing) => overlaps(boxOf(drawing), boxOf(train)) && order.indexOf(drawing) > order.indexOf(train));
      expect(blockers.map(({ key, depth }) => ({ key, depth, carriageDepth: train.depth })), `minute ${minute}: architecture cannot split the overlapping carriage/door render order`).toEqual([]);
    }
  });
});
});

describe('movement', () => {
describe('street dog movement', () => {
  it('runs every dog without input and reverses travel inside the street', () => {
    for (const { station, ids } of ROSTERS) {
      const game = new FakeGame({ room: `${station}Street`, from: station });
      const start = expectRoster(game, ids).map(({ x }) => x);
      const positions = ids.map(() => new Set<number>());
      const directions = ids.map(() => new Set<number>());
      let previous = start;
      for (let frame = 0; frame < 600; frame += 1) {
        game.run(100, 100);
        const current = expectRoster(game, ids).map(({ x }) => x);
        expectBounded(game);
        current.forEach((x, index) => {
          positions[index]?.add(x);
          const delta = x - (previous[index] ?? x);
          if (Math.abs(delta) > 0.01) directions[index]?.add(Math.sign(delta));
        });
        previous = current;
      }
      for (const [index, id] of ids.entries()) {
        expect(positions[index]?.size, `${id}: autonomous travel`).toBeGreaterThan(10);
        expect([...(directions[index] ?? [])].sort(), `${id}: turns instead of escaping`).toEqual([-1, 1]);
      }
      expect(game.opened).toEqual([]);
    }
  });

  it('keeps bounded motion with a long frame on a narrow street', () => {
    const game = new FakeGame({ room: 'samgoriSight', from: 'samgoriStreet' }, { size: { width: 320, height: 600 } });
    expectRoster(game, ['bukhanka', 'chernops']);
    game.run(60_000, 60_000);
    expectRoster(game, ['bukhanka', 'chernops']);
    expectBounded(game);
    const before = expectRoster(game, ['bukhanka', 'chernops']).map(({ x }) => x);
    game.run(200, 20);
    expectBounded(game);
    expect(expectRoster(game, ['bukhanka', 'chernops']).map(({ x }) => x)).not.toEqual(before);
  });

  it('keeps walking jumping and doors usable during a street round trip', () => {
    const game = new FakeGame({ room: 'samgoriStreet', from: 'samgori' });
    expectRoster(game, ['bukhanka', 'chernops']);
    const start = game.bodyMiddle();
    game.holdButton('right', 400);
    expect(game.bodyMiddle().x).toBeGreaterThan(start.x);
    game.run(20);
    const standing = game.bodyMiddle();
    game.holdButton('up', 160);
    expect(game.bodyMiddle().y).toBeLessThan(standing.y);
    game.run(2000);
    expect(game.bodyMiddle().y).toBeCloseTo(standing.y, 3);
    game.holdButton('left', 200);
    expect(game.bodyMiddle().x).toBeLessThan(standing.x);
    goThrough(game, 'right', 'samgoriSight');
    expectRoster(game, ['bukhanka', 'chernops']);
    goThrough(game, 'left', 'samgoriStreet');
    expectRoster(game, ['bukhanka', 'chernops']);
    goThrough(game, 'left', 'samgori');
    expectRoster(game, []);
    goThrough(game, 'left', 'samgoriStreet');
    expectRoster(game, ['bukhanka', 'chernops']);
  });

  it('keeps counts and refuses far-door taps through repeated visits', () => {
    const game = new FakeGame({ room: 'libertySquareStreet', from: 'libertySquare' }, { size: IPAD_LANDSCAPE });
    expectRoster(game, ['tatushka']);
    for (let visit = 0; visit < 3; visit += 1) {
      game.retreat('left');
      game.tapDoor('left');
      game.run(1000);
      expect(game.room, 'a far door still refuses a tap').toBe('libertySquareStreet');
      goThrough(game, 'left', 'libertySquare');
      expectRoster(game, []);
      goThrough(game, 'left', 'libertySquareStreet');
      expectRoster(game, ['tatushka']);
      game.run(200);
      expectRoster(game, ['tatushka']);
    }
    expect(game.opened).toHaveLength(6);
  });
});
});

describe('population', () => {
afterEach(() => vi.restoreAllMocks());

describe('street dog populations', () => {
  for (const { station, ids } of ROSTERS) {
    it(`shows the named dogs on both ${station} city streets`, () => {
      const game = new FakeGame({ room: `${station}Street`, from: station });
      expectRoster(game, ids);
      goThrough(game, 'right', `${station}Sight`);
      expectRoster(game, ids);
      expect(game.texts().join(' ')).not.toMatch(/bukhanka|chernops|bellops|tatushka|Буханка|Чернопс|Беллопс|Татушка/i);
    });

    it(`uses ${station} home routing even when the chosen pet is a dog`, () => {
      const game = new FakeGame({ room: station, from: 'firstTrain', kimonoOn: true }, { player: { homeStop: station, pet: 'dog', petName: 'Home pet' } });
      goThrough(game, 'left', 'street');
      expectRoster(game, ids);
      expect(game.pictures(PET_DOG_SITTING), 'the household dog is not the street population').toHaveLength(0);
      goThrough(game, 'left', 'ground');
      expectRoster(game, []);
      goThrough(game, 'left', 'street');
      expectRoster(game, ids);
    });
  }

  it('keeps dogs local while a real online player joins and leaves', () => {
    const meeting = new FakeMeeting();
    meetIn(meeting);
    const game = new FakeGame({ room: 'samgoriStreet', from: 'samgori' });
    expectRoster(game, ['bukhanka', 'chernops']);
    expect(otherBodies(game)).toHaveLength(0);
    meeting.players = [BOY_PLAYER];
    for (let step = 0; step < 10 && otherBodies(game).length !== 1; step += 1) game.run(20);
    expect(otherBodies(game)).toHaveLength(1);
    expectRoster(game, ['bukhanka', 'chernops']);
    expect(meeting.players).toEqual([BOY_PLAYER]);
    expect(meeting.sent.length).toBeGreaterThan(0);
    for (const { place, character } of meeting.sent) {
      expect(place).toBe('samgoriStreet');
      expect(character).toEqual({ x: expect.any(Number), pose: 'stand', gender: 'girl', age: 30, kimono: 'white', belt: 'white' });
    }
    meeting.players = [];
    game.run(20);
    expect(otherBodies(game)).toHaveLength(0);
    expectRoster(game, ['bukhanka', 'chernops']);
    expect(meeting.given).toEqual([]);
  });

  it('does not populate unrelated streets, platforms or indoor rooms from the home stop', () => {
    expectRoster(new FakeGame({ room: 'street' }, { player: { homeStop: 'samgori', pet: 'none' } }), ['bukhanka', 'chernops']);
    const emptyRooms: readonly RoomName[] = [
      'varketiliStreet', 'varketiliSight', 'isaniStreet', 'isaniSight',
      'universityStreet', 'clubStreet', 'samgori', 'aragveli300', 'libertySquare',
      'bedroom', 'hall', 'kitchen', 'ground', 'club', 'mcdonalds',
    ];
    for (const room of emptyRooms) {
      const game = new FakeGame({ room }, { player: { homeStop: 'samgori', pet: 'dog' } });
      expectRoster(game, []);
      game.run(200);
      expect(dogs(game), `${room}: no delayed street dogs`).toHaveLength(0);
      if (room === 'hall') expect(game.pictures(PET_DOG_SITTING)).toHaveLength(1);
    }
    expectRoster(new FakeGame({ room: 'street' }, { player: { homeStop: 'varketili' } }), []);
  });
});
});

describe('city street viewport scrolling', () => {
  afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

  it('scrolls the viewport smoothly past the central landmark in isaniSight', () => {
    vi.useFakeTimers();
    stubEnglishStorage();
    const scroll = new FakeRunGame({ room: 'isaniSight', from: 'isaniStreet', kimonoOn: true });
    const sight = scroll.pictures(SIGHTS.isani)[0];
    expect(sight).toBeDefined();
    const initialX = sight?.x ?? 0;
    scroll.keyDown('ArrowRight');
    scroll.run(8_000);
    scroll.keyUp('ArrowRight');
    expect(sight?.x ?? initialX).toBeLessThan(initialX - 400);
    expect(scroll.room).toBe('isaniSight');
  });
});

describe('metro discoveries', () => {
  function revealAlongStreet(game: FakeGame, leftPortalWorldX: number, discoveryWorldX: number): void {
    const relativeX = discoveryWorldX - leftPortalWorldX;
    const controls = Object.values(buttonLayout(game.window.width, game.window.height));
    for (let step = 0; step < 300; step += 1) {
      const x = portalCenter(boxOf(portal(game, 'leftDoor'))).x + relativeX;
      const hand = game.shown().find((node) => node.kind === 'circle' && node.interactive && !isCombatButton(node) && Math.abs(node.x - x) < 45
        && controls.every((control) => Math.hypot(control.x - node.x, control.y - node.y) > 1));
      if (hand !== undefined && x > 80 && x < 720) {
        game.tap(hand);
        game.run(20);
        return;
      }
      if (game.bodyMiddle().x >= x) return;
      game.holdButton('right', 50, 50);
    }
  }

  beforeEach(() => { stubEnglishStorage(); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('finds the landmark surprise after taking the visitor stairs and turning the corner', () => {
    const game = new FakeGame({ room: 'isani', from: 'firstTrain' }, { size: { width: 800, height: 600 }, player: { homeStop: 'samgori' } });
    travel(game, 'leftDoor', 'isaniStreet');
    travel(game, 'door', 'isaniSight');
    revealAlongStreet(game, 400, 2010);
    expect(game.shown().map(({ text }) => text)).toContainEqual(expect.stringMatching(/the window has a fish[.!]?$/i));
  });

  it('offers the playground surprise to a visitor without substituting it on the resident street', () => {
    const size = { width: 800, height: 600 };
    const visitor = new FakeGame({ room: 'varketili', from: 'firstTrainBack' }, { size, player: { homeStop: 'isani' } });
    const resident = new FakeGame({ room: 'varketili', from: 'firstTrainBack' }, { size, player: { homeStop: 'varketili' } });
    travel(visitor, 'leftDoor', 'varketiliStreet');
    travel(resident, 'leftDoor', 'street');
    revealAlongStreet(visitor, 1200, 1800);
    revealAlongStreet(resident, 400, 1800);
    const playground = expect.stringMatching(/a playground for ants[.!]?$/i);
    expect(visitor.shown().map(({ text }) => text)).toContainEqual(playground);
    expect(resident.shown().map(({ text }) => text)).not.toContainEqual(playground);
  });
});

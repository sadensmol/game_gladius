import { afterEach, beforeEach, expect, it, vi, assert, describe } from 'vitest';
import { STAR, BOY, BOY_GI, BOY_MOVING_SIDE, PASSENGERS, TRAINER_HELLO, TRAINER_LATE, TRAINER_START } from '../assets';
import type { Language } from '../language';
import { FakeGame, boxOf, TOLERANCE, clockAtMinute, goThrough, jump, LEG_MS, MINUTE_MS } from '../test-support/fake-game';
import { BOY_PLAYER, FakeMeeting, live, meetIn, otherBody, otherBodies } from '../test-support/meet-server';
import { CHARACTER_REGISTRY_KEY } from '../character';
import { type Meeting, MEETING_KEY, serverMeeting, type GameSession } from '../meet/meeting';
import { buttonLayout, TrainingScene, type RoomName, handPlace, type HandButton, type RoomPerson } from './training';
import { type SharedAppearance, type OtherPlayer } from '../meet/wire';
import { clockAt } from '../test-support/native-hud';
import { create, fromBinary, toBinary, type MessageInitShape } from '@bufbuild/protobuf';
import { GAME_CLOCK_KEY, type GameClock } from '../game-clock';
import { SCENE_GAMEPLAY_KEY, type SceneGameplay, type PlaceState, type TrainSeat } from '../meet/gameplay';
import { HydrationStateSchema, WholeBottleSchema } from '../meet/gen/gladius/meet/v2/hydration_pb';
import { ClientFrameSchema, Facing, ServerFrameSchema, type OwnerSnapshotSchema } from '../meet/gen/gladius/meet/v2/meet_pb';
import { SchoolStateSchema } from '../meet/gen/gladius/meet/v2/school_pb';
import { showNotice } from '../notices';
import { runningGait } from '../person-motion';
import { AUTHORITY_UNAVAILABLE } from './item-cue-texts';
import { inventoryLayout } from './inventory-bar';
import { roomScale } from './room-geometry';
import { schoolRoomBoxes } from './school-environment';
import { TEXTS } from '../texts';
import { openCombinedGame } from '../test-support/combined-game';
import { characterLook } from '../character-look';
import { toWireIntent } from '../meet/gameplay-codec';
import { addOthers, type OthersStage } from './others';
import { personBox, type StandingPerson } from './person-place';
import { client, ready } from '../test-support/authority-harness';
import { combatButtonPlaces } from './combat-controls';
import { pushUpButtonPlace } from './club';

function otherHands(game: FakeGame): ReturnType<FakeGame['shown']> {
  return game.shown().filter((shown) => shown.kind === 'circle' && shown.interactive && shown.name === 'high-five-hand');
}

const sceneRuntime = vi.hoisted(() => ({
  scene: undefined as unknown,
  scenes: [] as object[],
  onConstruct: undefined as ((scene: any) => void) | undefined,
}));
vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Loader: { Events: { COMPLETE: 'complete', FILE_COMPLETE: 'filecomplete' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class {
    constructor(_config?: unknown) {
      sceneRuntime.scenes.push(this);
      sceneRuntime.onConstruct?.(this);
    }
  },
}));

vi.mock('../notices', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../notices')>();
  return { ...actual, showNotice: vi.fn((...args: Parameters<typeof actual.showNotice>) => actual.showNotice(...args)) };
});

vi.mock('../person-motion', async (original) => {
  const mod = await original<typeof import('../person-motion')>();
  return { ...mod, runningGait: vi.fn(mod.runningGait) };
});

describe('others', () => {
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
  const game = new FakeGame({ room: 'club', from: 'clubStreet', late: true, kimonoOn: true });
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

it('offers no high five to a busy peer and restores the interaction when the peer is free', () => {
  const meeting = new FakeMeeting();
  meetIn(meeting);
  const game = new FakeGame({ room: 'passage', from: 'stationSquare' });
  game.holdButton('right', 600);
  live(game, 100);
  const x = meeting.sent.at(-1)?.character.x;
  expect(x).toBeTypeOf('number');
  const busy = { ...BOY_PLAYER, x: x ?? 0.5, busy: true };
  meeting.players = [busy];
  live(game, 100);
  expect(otherHands(game), 'an unavailable peer must not offer a hand').toEqual([]);
  meeting.comingFives = [busy.id];
  live(game, 100);
  expect(game.pictures(STAR), 'a stale event from a busy peer must not celebrate').toEqual([]);
  expect(meeting.given).toEqual([]);
  meeting.players = [{ ...busy, busy: false }];
  live(game, 100);
  const [hand] = otherHands(game);
  expect(hand).toBeDefined();
  if (hand !== undefined) game.tap(hand);
  expect(meeting.given).toEqual([busy.id]);
  expect(game.pictures(STAR).length).toBeGreaterThan(0);
});
});

describe('training-meeting', () => {
  beforeEach(() => { sceneRuntime.onConstruct = (scene: any) => {
      runtime.scene = scene;
      let events: object;
      Object.defineProperty(scene, 'events', {
        get: () => events,
        set: (value: { on: (event: string, listener: () => void) => unknown }) => {
          const on = value.on;
          value.on = (event, listener) => {
            if (event === 'wake') runtime.resume = listener;
            return on(event, listener);
          };
          events = value;
        },
      });}; });
  afterEach(() => { sceneRuntime.onConstruct = undefined; });
const runtime = { scene: undefined as unknown, resume: undefined as (() => void) | undefined };



afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it('keeps lesson presence suspended through global resizes until explicit resume', () => {
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null, setItem: () => undefined });
  const meeting = new FakeMeeting();
  const transport: Meeting = meeting;
  const publish = vi.spyOn(transport, 'here');
  meetIn(transport);
  const game = new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true }, { hasSounds: false, player: { age: 30 } });
  const scene = runtime.scene;
  assert(scene instanceof TrainingScene);
  scene.scene.launch = vi.fn();
  scene.scene.sleep = vi.fn();
  game.run(100);
  expect(publish.mock.calls.at(-1)?.[2], 'warm-up eligibility').toBe(true);
  for (let ms = 0; ms < 120_000 && !game.texts().includes('Practice'); ms += 100) game.run(100);
  const practice = game.shown().find(({ kind, text }) => kind === 'text' && text === 'Practice');
  assert(practice !== undefined);
  expect(publish.mock.calls.at(-1)?.[2], 'eligibility after preparation').toBe(false);
  const box = boxOf(practice);
  game.tap({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
  game.run(1800);
  expect(publish.mock.calls.at(-1)?.[2], 'practice eligibility').toBe(true);
  game.tap(buttonLayout(game.window.width, game.window.height).settings);
  expect(meeting.aways).toBe(0);
  expect(publish.mock.calls.at(-1)?.[2], 'settings retain the public actor as busy').toBe(true);
  const published = meeting.sent.length;
  for (const size of [{ width: 820, height: 1180 }, { width: 0, height: 0 }, { width: 1280, height: 720 }]) {
    game.resize(size);
    expect(meeting.sent, 'global resize must not publish while settings are open').toHaveLength(published);
    game.run(1000);
    expect(meeting.sent, 'paused layouts must not re-enter the club').toHaveLength(published);
  }
  const get = scene.registry.get.bind(scene.registry);
  vi.spyOn(scene.registry, 'get').mockImplementation((key) => key === CHARACTER_REGISTRY_KEY
    ? { gender: 'boy', age: 50, name: 'Private', pet: 'none', belt: 'white', kimono: 'black', floor: 1 }
    : get(key));
  assert(runtime.resume !== undefined);
  runtime.resume();
  expect(publish.mock.calls.at(-1)?.[2], 'resumed practice remains unavailable for high fives').toBe(true);
  expect(meeting.sent.length).toBeGreaterThan(published);
  expect(meeting.sent.at(-1)?.character).toEqual(expect.objectContaining({ gender: 'boy', age: 50, kimono: 'black' }));
  game.run(3500);
  expect(game.texts()).not.toContain('Frame');
  game.run(100);
  expect(game.texts()).toContain('Frame');
});
});

describe('high-five', () => {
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
});

describe('other-players', () => {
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
      // a standing kimono peer turns to its side, here right
      expect(
        game.shown().filter(({ kind, key, x, y, depth }) => kind === 'image' && key === 'room-boy-gi-moving-side' && depth === body.depth && Math.hypot(x - body.x, y - body.y) <= TOLERANCE),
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
});

describe('managed-training-scene', () => {

const EPOCH = '0123456789abcdef0123456789abcdef';
const CREDENTIAL = new Uint8Array(32).fill(9);

class ManagedSocket extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 3;
  static all: ManagedSocket[] = [];
  readyState = ManagedSocket.CONNECTING;
  binaryType = 'blob';
  readonly sent: Uint8Array[] = [];

  constructor(readonly url: string) {
    super();
    ManagedSocket.all.push(this);
  }

  send(value: Uint8Array): void {
    assert(this.readyState === ManagedSocket.OPEN);
    this.sent.push(Uint8Array.from(value));
  }

  open(): void {
    this.readyState = ManagedSocket.OPEN;
    this.dispatchEvent(new Event('open'));
  }

  close(): void {
    this.readyState = ManagedSocket.CLOSED;
    this.dispatchEvent(new Event('close'));
  }

  receive(payload: MessageInitShape<typeof ServerFrameSchema>['payload']): void {
    const bytes = toBinary(ServerFrameSchema, create(ServerFrameSchema, { version: 2, payload }));
    this.dispatchEvent(new MessageEvent('message', { data: Uint8Array.from(bytes).buffer }));
  }

  frames() {
    return this.sent.map((bytes) => fromBinary(ClientFrameSchema, bytes));
  }

  intents() {
    return this.frames()
      .filter((frame) => frame.payload.case === 'intent')
      .map((frame) => (frame.payload.case === 'intent' ? frame.payload.value : undefined))
      .filter((intent) => intent !== undefined);
  }
}

type OwnerInit = Exclude<MessageInitShape<typeof OwnerSnapshotSchema>, { readonly $typeName: string }>;

const BASE_CORE: NonNullable<OwnerInit['core']> = {
  rest: { kind: 1, preRestX: 400, toiletOpen: false },
  holders: [],
  restaurant: { step: 1, dishes: [] },
  club: { phase: 1, pushUps: 0, repeatMs: 0, warmUpMs: 0, fromX: 0, gatherMs: 0, greetingMs: 0, practice: { phase: 1 } },
};

function ownerInit(overrides: OwnerInit = {}): OwnerInit {
  return {
    generation: 1n,
    sequence: 1n,
    appliedRequest: 0n,
    entry: 0n,
    gameTimeMs: 480_000,
    place: {
      room: 'bedroom',
      instance: 'bedroom-1',
      width: 800,
      floorY: 580,
      minX: 100,
      maxX: 700,
      targets: [],
      seats: [],
      npcs: [],
    },
    actor: { worldX: 400, floorY: 580, pose: 1, direction: 0, kimonoOn: true },
    inventory: { slots: [] },
    profile: { gender: 1, age: 30, kimono: 'blue', belt: 2, homeStop: 'varketili', floor: 3 },
    core: BASE_CORE,
    paused: false,
    domains: [],
    sources: [],
    activities: [],
    ...overrides,
  };
}

function attach(socket: ManagedSocket, snapshot: OwnerInit, status: 1 | 2 = 1): void {
  const generation = snapshot.generation ?? 1n;
  const sequence = snapshot.sequence ?? 1n;
  socket.receive({ case: 'session', value: { epoch: EPOCH, sequence, mode: 2, gameTimeMs: snapshot.gameTimeMs ?? 480_000, generation } });
  socket.receive({ case: 'ownerSnapshot', value: { ...snapshot, resumeCredential: CREDENTIAL } });
  socket.receive({ case: 'openResult', value: { status, generation, ownerSequence: sequence } });
}

function target(id: string, centerX: number, reach = 140) {
  return { id, bounds: { x: centerX - 40, y: 360, width: 80, height: 180 }, centerX, centerY: 450, reach, reachKind: 1, enabled: true };
}

let activeSessions: GameSession[] = [];
let sessionStore = new Map<string, string>();

function startManaged(data: Parameters<typeof openCombinedGame>[0]) {
  ManagedSocket.all = [];
  sessionStore = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => sessionStore.get(key) ?? null,
    setItem: (key: string, value: string) => { sessionStore.set(key, value); },
    removeItem: (key: string) => { sessionStore.delete(key); },
  });
  vi.stubGlobal('location', new URL('https://game.test/'));
  vi.stubGlobal('WebSocket', ManagedSocket);

  const sessions = new Map<GameClock, GameSession>();
  let keyboard: { emit: (event: string, payload: unknown) => void } | undefined;
  let pointer: { emit: (event: string, payload: unknown) => void } | undefined;
  const createScene = TrainingScene.prototype.create;
  vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, ...args) {
    keyboard = this.input.keyboard as unknown as { emit: (event: string, payload: unknown) => void };
    pointer = this.input as unknown as { emit: (event: string, payload: unknown) => void };
    const clock: GameClock = this.registry.get(GAME_CLOCK_KEY);
    let session = sessions.get(clock);
    if (session === undefined) {
      session = serverMeeting(clock);
      sessions.set(clock, session);
      activeSessions.push(session);
    }
    this.registry.set(MEETING_KEY, session);
    this.registry.set(SCENE_GAMEPLAY_KEY, { kind: 'managed', session } satisfies SceneGameplay);
    return createScene.apply(this, args);
  });

  const game = openCombinedGame(data);
  for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
  game.start();
  const socket = ManagedSocket.all[0];
  assert(socket !== undefined);
  socket.open();
  const session = sessions.get(game.clock());
  assert(session !== undefined);
  const rawKey = (code: string, type: 'keydown' | 'keyup' = 'keydown', modifiers: { readonly ctrlKey?: boolean } = {}): void => {
    assert(keyboard !== undefined);
    keyboard.emit(type, {
      code,
      key: code === 'ControlLeft' ? 'Control' : code === 'Space' ? ' ' : code,
      type,
      repeat: false,
      altKey: false,
      ctrlKey: modifiers.ctrlKey ?? false,
      metaKey: false,
      target: { tagName: 'BODY' },
      preventDefault: () => undefined,
    });
  };
  const release = (place: { x: number; y: number }): void => {
    assert(pointer !== undefined);
    pointer.emit('pointerup', { id: 1, x: place.x, y: place.y, wasCanceled: false });
  };
  return { game, socket, session, rawKey, release };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

afterEach(() => {
  for (const session of activeSessions.splice(0)) session.destroy();
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

type ClubInit = NonNullable<NonNullable<OwnerInit['core']>['club']>;
type Gender = 'girl' | 'boy';

const PUSH_UPS_CLUB: ClubInit = { phase: 2, pushUps: 99, repeatMs: 0, warmUpMs: 0, fromX: 0, gatherMs: 0, greetingMs: 0, practice: { phase: 1 } };
const WARM_UP_CLUB: ClubInit = { ...PUSH_UPS_CLUB, phase: 4, pushUps: 100, warmUpMs: 400, fromX: 1200 };
const LATER_WARM_UP_CLUB: ClubInit = { ...WARM_UP_CLUB, warmUpMs: 20_000 };
const GATHERING_CLUB: ClubInit = { ...WARM_UP_CLUB, phase: 5, warmUpMs: 60_000, gatherMs: 500 };
const READY_CLUB: ClubInit = { ...WARM_UP_CLUB, phase: 6, warmUpMs: 60_000, gatherMs: 3_000 };
const PRACTICE_CLUB: ClubInit = { ...READY_CLUB, phase: 7, practice: { phase: 3, correctCount: 0, feedback: 1 } };

const HELLO_WORDS: Readonly<Record<Language, string>> = {
  ka: 'გამარჯობა! მოდი ვარჯიშზე!',
  ru: 'Привет! Приходи на тренировку!',
  uk: 'Привіт! Приходь на тренування!',
  en: 'Hi! Come to training!',
};
const LATE_WORDS: Readonly<Record<Language, Readonly<Record<Gender, string>>>> = {
  ka: { girl: 'დაიგვიანე! ასი აჯიმანია გააკეთე!', boy: 'დაიგვიანე! ასი აჯიმანია გააკეთე!' },
  ru: { girl: 'Ты опоздала! Отожмись сто раз!', boy: 'Ты опоздал! Отожмись сто раз!' },
  uk: { girl: 'Ти запізнилася! Віджмися сто разів!', boy: 'Ти запізнився! Віджмися сто разів!' },
  en: { girl: 'You are late! Do a hundred push-ups!', boy: 'You are late! Do a hundred push-ups!' },
};
const START_WORDS: Readonly<Record<Language, string>> = {
  ka: 'ვიწყებთ ვარჯიშს!',
  ru: 'Начинаем тренировку!',
  uk: 'Починаємо тренування!',
  en: "Let's start the training!",
};

function lateClubSnapshot(sequence: bigint, club: ClubInit, gender: Gender): OwnerInit {
  return ownerInit({
    sequence,
    place: { room: 'club', instance: 'club-1', width: 2400, floorY: 580, minX: 100, maxX: 2300, targets: [], seats: [], npcs: [] },
    actor: { worldX: 1200, floorY: 580, pose: 1, direction: 0, kimonoOn: true },
    profile: { gender: gender === 'girl' ? 1 : 2, age: 30, kimono: 'blue', belt: 2, homeStop: 'varketili', floor: 3 },
    core: { rest: { kind: 1, preRestX: 400, toiletOpen: false }, holders: [], restaurant: { step: 1, dishes: [] }, club },
  });
}

function lateInManagedClub({ language = 'en', gender = 'girl', hasSounds }: { readonly language?: Language; readonly gender?: Gender; readonly hasSounds?: boolean } = {}) {
  ManagedSocket.all = [];
  sessionStore = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => sessionStore.get(key) ?? null,
    setItem: (key: string, value: string) => { sessionStore.set(key, value); },
    removeItem: (key: string) => { sessionStore.delete(key); },
  });
  vi.stubGlobal('location', new URL('https://game.test/'));
  vi.stubGlobal('WebSocket', ManagedSocket);
  vi.stubGlobal('localStorage', { getItem: (key: string) => (key === 'gladius.language' ? language : null), setItem: () => undefined });
  const clock = clockAt('tuesday', 11);
  const session = serverMeeting(clock);
  activeSessions.push(session);
  const game = new FakeGame({ room: 'club', from: 'clubStreet', kimonoOn: true }, { clock, gameplay: { kind: 'managed', session }, player: { gender }, hasSounds });
  const socket = ManagedSocket.all[0];
  assert(socket !== undefined);
  socket.open();
  let sequence = 1n;
  attach(socket, lateClubSnapshot(sequence, PUSH_UPS_CLUB, gender));
  game.run(40);
  const next = (club: ClubInit): void => {
    sequence += 1n;
    socket.receive({ case: 'ownerSnapshot', value: lateClubSnapshot(sequence, club, gender) });
    game.run(40);
  };
  return { game, next };
}

describe('managed-mode TrainingScene integration', () => {
  it('reconciles snapshots, beltless profile stability, covers, toiletOpen, room restarts, and refusal notices', () => {
    const { game, socket } = startManaged({ room: 'bedroom' });
    expect(socket.frames()[0]?.payload.case).toBe('openGame');

    const initial = ownerInit({
      sequence: 1n,
      profile: { gender: 1, age: 30, kimono: 'blue', homeStop: 'varketili', floor: 3 },
      inventory: {
        slots: [
          { index: 0, item: 'apple', sourceId: 'kitchen.fridge.apple' },
          { index: 1, item: 'plate', sourceId: 'kitchen.wallCabinet.plate' },
        ],
        selected: 0,
      },
      core: {
        ...BASE_CORE,
        rest: { kind: 2, preRestX: 400, toiletOpen: false },
        holders: [1],
      },
    });
    attach(socket, initial);
    game.run(40);

    const bodyAfterSync = game.body();
    game.run(60);
    expect(game.body()).toBe(bodyAfterSync);
    expect(game.pictures('bed-blanket')).toHaveLength(1);
    expect(game.pictures('bedside-table-open')).toHaveLength(1);

    const toiletSnapshot = ownerInit({
      sequence: 2n,
      entry: 1n,
      place: {
        room: 'toilet',
        instance: 'toilet-1',
        width: 800,
        floorY: 580,
        minX: 100,
        maxX: 700,
        targets: [target('toilet', 400)],
        seats: [],
        npcs: [],
      },
      inventory: initial.inventory,
      core: {
        ...BASE_CORE,
        rest: { kind: 5, preRestX: 400, toiletOpen: true },
      },
    });
    socket.receive({ case: 'ownerSnapshot', value: toiletSnapshot });
    game.run(40);
    expect(game.room()).toBe('toilet');
    expect(game.pictures('toilet-open')).toHaveLength(1);
    expect(game.pictures('bath-front')).toHaveLength(1);

    let seq = 3n;
    let req = 1n;
    for (const [refusal, expectedNotice] of [[5, 'inventoryFull'], [3, 'comeCloser'], [4, 'inventoryBusy']] as const) {
      game.key('Digit2');
      expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'selectSlot', value: { slot: 1 } });
      socket.receive({ case: 'ownerSnapshot', value: { ...toiletSnapshot, sequence: seq, appliedRequest: req } });
      socket.receive({ case: 'intentResult', value: { generation: 1n, request: req, status: 2, refusal, ownerSequence: seq } });
      game.run(20);
      expect(showNotice).toHaveBeenCalledWith(expectedNotice);
      seq += 1n;
      req += 1n;
    }

    game.key('Digit2');
    socket.receive({ case: 'ownerSnapshot', value: { ...toiletSnapshot, sequence: seq, appliedRequest: req } });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: req, status: 2, refusal: 1, ownerSequence: seq } });
    game.run(20);
    expect(game.words()).toContain(AUTHORITY_UNAVAILABLE.en);
  });

  it('shows managed train seat hands, sends sit and stand intents, syncs train NPCs, and keeps varketiliShop peers visible', () => {
    const { game, socket, session } = startManaged({ room: 'firstTrain', from: 'varketili', kimonoOn: true });
    const seats = [
      { seat: 1, occupant: 0, anchor: { worldX: 220, floorY: 580 } },
      { seat: 2, occupant: 2, npc: 1, anchor: { worldX: 300, floorY: 580 } },
      { seat: 3, occupant: 0, anchor: { worldX: 500, floorY: 580 } },
      { seat: 4, occupant: 0, anchor: { worldX: 580, floorY: 580 } },
    ];
    const trainPlace = {
      room: 'firstTrain',
      instance: 'train-first-480000',
      width: 800,
      floorY: 580,
      minX: 140,
      maxX: 660,
      targets: [],
      seats,
      npcs: [{ id: 1, picture: PASSENGERS[0]!.key, worldX: 300, seat: 2 }],
      journey: { train: 'firstTrain', currentStop: 'varketili', doorsOpen: false, nextEventGameMs: 500_000 },
    };
    const trainSnapshot = ownerInit({
      sequence: 1n,
      place: trainPlace,
      actor: { worldX: 220, floorY: 580, pose: 1, direction: 0, kimonoOn: true },
    });
    attach(socket, trainSnapshot);
    game.run(40);

    expect(game.pictures(PASSENGERS[0]!.key)).toHaveLength(1);
    const seat1Hand = handPlace('seat1', game.window.width, game.window.height);
    expect(game.shown().some((node) => node.kind === 'circle' && node.interactive && Math.hypot(node.x - seat1Hand.x, node.y - seat1Hand.y) < 1)).toBe(true);

    game.key('Space');
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'sit', value: { seat: 1 } });

    const seatedSnapshot = ownerInit({
      sequence: 2n,
      appliedRequest: 1n,
      place: {
        ...trainPlace,
        seats: seats.map((entry) => entry.seat === 1 ? { ...entry, occupant: 1, publicPlayerId: 1n } : entry),
      },
      actor: { worldX: 220, floorY: 580, pose: 4, seat: 1, direction: 0, kimonoOn: true },
    });
    socket.receive({ case: 'ownerSnapshot', value: seatedSnapshot });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 1n, status: 1, ownerSequence: 2n } });
    game.run(40);

    game.key('Space');
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'stand', value: {} });

    const shopSnapshot = ownerInit({
      sequence: 3n,
      appliedRequest: 2n,
      entry: 1n,
      place: {
        room: 'varketiliShop',
        instance: 'varketili-shop',
        width: 800,
        floorY: 580,
        minX: 100,
        maxX: 700,
        targets: [target('shopCounter', 400)],
        seats: [],
        npcs: [],
      },
      actor: { worldX: 400, floorY: 580, pose: 1, direction: 0, kimonoOn: true },
    });
    socket.receive({ case: 'ownerSnapshot', value: shopSnapshot });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 2n, status: 1, ownerSequence: 3n } });
    game.run(40);
    expect(game.room()).toBe('varketiliShop');

    socket.receive({
      case: 'players',
      value: {
        generation: 1n,
        sequence: 1n,
        entry: 1n,
        players: [{ id: 9n, character: { x: 0.4, pose: 1, gender: 2, age: 25, kimono: 'red', belt: 2 } }],
      },
    });
    game.run(40);
    expect(session.others()).toMatchObject([{ id: 9, gender: 'boy', kimono: 'red' }]);
    expect(game.pictures('room-boy-gi-moving-side')).toHaveLength(1);

    game.key('Space');
    expect(game.words()).toContain(TEXTS.en.shop.buy);
    game.text(TEXTS.en.shop.items.apple);
    game.text(TEXTS.en.shop.buy);
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'shopBuy', value: { sku: 2 } });
  });

  it('runs watchStove countdown in managed mode and submits use-target when collecting the cooked dish', () => {
    const { game, socket } = startManaged({ room: 'kitchen', from: 'hall' });
    const cookingSnapshot = ownerInit({
      sequence: 1n,
      gameTimeMs: 480_000,
      place: {
        room: 'kitchen',
        instance: 'kitchen-1',
        width: 800,
        floorY: 580,
        minX: 100,
        maxX: 700,
        targets: [target('cookedPasta', 400)],
        seats: [],
        npcs: [],
      },
      core: {
        ...BASE_CORE,
        cooking: { dish: 2, readyAtGameMs: 485_000 },
      },
    });
    attach(socket, cookingSnapshot);
    game.run(40);
    expect(game.words()).toContain('5');

    socket.receive({ case: 'ownerSnapshot', value: { ...cookingSnapshot, sequence: 2n, gameTimeMs: 485_000 } });
    game.run(40);
    expect(game.words()).not.toContain('5');
    expect(game.words()).toContain('Take · Cooked pasta');
    game.text('Take · Cooked pasta');
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'useTarget', value: { targetId: 'cookedPasta' } });
  });

  it('sends pause, setName, edit-profile, and resume onWake, retries resume after recovery, and clears authority on expired open', () => {
    const { game, socket } = startManaged({ room: 'bedroom' });
    const base = ownerInit({ sequence: 1n });
    attach(socket, base);
    game.run(40);

    game.button('settings');
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'pause', value: {} });
    socket.receive({ case: 'ownerSnapshot', value: { ...base, sequence: 2n, appliedRequest: 1n, paused: true } });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 1n, status: 1, ownerSequence: 2n } });

    game.field(0, 'Luka');
    game.text('Done');
    expect(socket.frames().some((frame) => frame.payload.case === 'profile' && frame.payload.value.name === 'Luka')).toBe(true);
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'editProfile' });

    socket.receive({ case: 'ownerSnapshot', value: { ...base, sequence: 3n, appliedRequest: 2n, paused: true } });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 2n, status: 1, ownerSequence: 3n } });
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'resume', value: {} });

    socket.receive({ case: 'ownerSnapshot', value: { ...base, sequence: 4n, appliedRequest: 3n, paused: false } });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 3n, status: 1, ownerSequence: 4n } });
    game.run(40);

    game.button('gameSettings');
    socket.receive({ case: 'ownerSnapshot', value: { ...base, sequence: 5n, appliedRequest: 4n, paused: true } });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 4n, status: 1, ownerSequence: 5n } });

    socket.close();
    game.text('Back');
    vi.advanceTimersByTime(1000);
    const reconnected = ManagedSocket.all[1];
    assert(reconnected !== undefined);
    reconnected.open();
    attach(reconnected, { ...base, generation: 2n, sequence: 6n, appliedRequest: 0n, paused: true }, 2);
    game.run(40);
    expect(reconnected.intents().at(-1)?.body).toMatchObject({ case: 'editProfile' });
    reconnected.receive({ case: 'ownerSnapshot', value: { ...base, generation: 2n, sequence: 7n, appliedRequest: 1n, paused: true } });
    reconnected.receive({ case: 'intentResult', value: { generation: 2n, request: 1n, status: 1, ownerSequence: 7n } });
    expect(reconnected.intents().at(-1)?.body).toMatchObject({ case: 'resume', value: {} });

    expect(sessionStore.get('gladius.authority')).toBeDefined();
    reconnected.close();
    vi.advanceTimersByTime(1000);
    const expiredSocket = ManagedSocket.all[2];
    assert(expiredSocket !== undefined);
    expiredSocket.open();
    expiredSocket.receive({ case: 'openResult', value: { status: 3, generation: 0n, ownerSequence: 0n } });
    expect(sessionStore.get('gladius.authority')).toBeUndefined();
  });

  it('wires managed McDonald\'s menu open and dish toggle intents', () => {
    const { game, socket } = startManaged({ room: 'mcdonalds', from: 'clubStreet', kimonoOn: true });
    const restaurantBase = ownerInit({
      sequence: 1n,
      place: {
        room: 'mcdonalds',
        instance: 'mcdonalds-1',
        width: 800,
        floorY: 580,
        minX: 100,
        maxX: 700,
        targets: [target('counter', 400)],
        seats: [],
        npcs: [],
      },
    });
    attach(socket, restaurantBase);
    game.run(40);
    game.key('Space');
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'restaurant', value: { action: 1 } });

    socket.receive({
      case: 'ownerSnapshot',
      value: {
        ...restaurantBase,
        sequence: 2n,
        appliedRequest: 1n,
        core: { ...BASE_CORE, restaurant: { step: 2, dishes: [] } },
      },
    });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 1n, status: 1, ownerSequence: 2n } });
    game.run(40);
    game.text(TEXTS.en.mcdonalds.dishes.burger);
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'restaurant', value: { action: 3, dish: 1 } });
  });

  it('accepts managed club hydration recovery pose without seat and sends drink, suspend, and continue intents', () => {
    const { game, socket, session } = startManaged({ room: 'club', from: 'clubStreet', kimonoOn: true });
    const clubBase = ownerInit({
      sequence: 1n,
      place: {
        room: 'club',
        instance: 'club-1',
        width: 2400,
        floorY: 580,
        minX: 100,
        maxX: 2300,
        targets: [],
        seats: [],
        npcs: [],
      },
      actor: { worldX: 1200, floorY: 580, pose: 4, direction: 0, kimonoOn: true },
      inventory: {
        slots: [{
          index: 0,
          item: 'waterBottle',
          sourceId: 'kitchen.fridge.waterBottle',
          details: { case: 'waterBottle', value: create(WholeBottleSchema, { remainingSips: 5 }) },
        }],
        selected: 0,
      },
      core: {
        ...BASE_CORE,
        club: { phase: 7, pushUps: 0, repeatMs: 0, warmUpMs: 6000, fromX: 1200, gatherMs: 1000, greetingMs: 1800, practice: { phase: 3, correctCount: 0, feedback: 1 } },
      },
      domains: [{
        value: {
          case: 'hydration',
          value: create(HydrationStateSchema, { phase: 2, remainingGameMs: 3000, sips: 1, viewSuspended: false, illnessSequence: 1n }),
        },
      }],
    });
    attach(socket, clubBase);
    game.run(40);
    expect(session.owner()?.actor.pose).toBe('sit');
    expect(session.owner()?.actor.seat).toBeUndefined();
    expect(game.words()).toContain('Drink');

    game.text('Drink');
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'hydrationDrink', value: {} });
    socket.receive({ case: 'ownerSnapshot', value: { ...clubBase, sequence: 2n, appliedRequest: 1n } });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 1n, status: 1, ownerSequence: 2n } });

    game.resize({ width: 0, height: 0 });
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'hydrationSuspend', value: {} });
    socket.receive({ case: 'ownerSnapshot', value: { ...clubBase, sequence: 3n, appliedRequest: 2n } });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 2n, status: 1, ownerSequence: 3n } });

    game.resize({ width: 1180, height: 820 });
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'hydrationContinue', value: {} });
  });

  it('reconciles School No. 98 classroom rooms and submits fenced schoolAnswer intents', () => {
    const { game, socket } = startManaged({ room: 'school98', from: 'avlabariStreet', schoolArea: 'hall', kimonoOn: true });
    const schoolBase = ownerInit({
      sequence: 1n,
      gameTimeMs: 860_000,
      place: {
        room: 'school98A',
        instance: 'school98-a',
        width: 800,
        floorY: 580,
        minX: 100,
        maxX: 700,
        targets: [],
        seats: [],
        npcs: [],
      },
      domains: [{
        value: {
          case: 'school',
          value: create(SchoolStateSchema, {
            revision: 3n,
            arrival: 2,
            area: 3,
            returnRoute: 3,
            entryArea: 2,
            phase: 2,
            lessonIndex: 0,
            revisionMode: false,
            serving: false,
          }),
        },
      }],
    });
    attach(socket, schoolBase);
    game.run(40);
    expect(game.words()).not.toContain(AUTHORITY_UNAVAILABLE.en);
    expect(game.words().some((word) => word.includes(TEXTS.en.school.activities[0].question))).toBe(true);
    game.text(TEXTS.en.bjj.moves.frame);
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'schoolAnswer', value: { expectedRevision: 3n, answerIndex: 0 } });
  });

  it('resumes club practice after managed settings onWake and guards hydration-continue against per-frame flooding', () => {
    const { game, socket } = startManaged({ room: 'club', from: 'clubStreet', kimonoOn: true });
    const clubBase = ownerInit({
      sequence: 1n,
      place: {
        room: 'club',
        instance: 'club-1',
        width: 2400,
        floorY: 580,
        minX: 100,
        maxX: 2300,
        targets: [],
        seats: [],
        npcs: [],
      },
      actor: { worldX: 1200, floorY: 580, pose: 1, direction: 0, kimonoOn: true },
      core: {
        ...BASE_CORE,
        club: { phase: 7, pushUps: 0, repeatMs: 0, warmUpMs: 6000, fromX: 1200, gatherMs: 1000, greetingMs: 1800, practice: { phase: 3, correctCount: 0, feedback: 1 } },
      },
      domains: [{
        value: {
          case: 'hydration',
          value: create(HydrationStateSchema, { phase: 1, elapsedGameMs: 1000, sips: 1, viewSuspended: false, illnessSequence: 0n }),
        },
      }],
    });
    attach(socket, clubBase);
    game.run(40);

    game.button('gameSettings');
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'pause' });
    socket.receive({ case: 'ownerSnapshot', value: { ...clubBase, sequence: 2n, appliedRequest: 1n, paused: true } });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 1n, status: 1, ownerSequence: 2n } });

    game.text('Back');
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'editProfile' });
    socket.receive({ case: 'ownerSnapshot', value: { ...clubBase, sequence: 3n, appliedRequest: 2n, paused: true } });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 2n, status: 1, ownerSequence: 3n } });
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'resume' });
    socket.receive({ case: 'ownerSnapshot', value: { ...clubBase, sequence: 4n, appliedRequest: 3n, paused: false } });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 3n, status: 1, ownerSequence: 4n } });
    game.run(40);

    game.text(TEXTS.en.bjj.moves.frame);
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'club', value: { action: 5, move: 1 } });
    socket.receive({ case: 'ownerSnapshot', value: { ...clubBase, sequence: 5n, appliedRequest: 4n } });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 4n, status: 1, ownerSequence: 5n } });

    game.resize({ width: 0, height: 0 });
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'hydrationSuspend' });
    const suspendedDomain = [{
      value: {
        case: 'hydration' as const,
        value: create(HydrationStateSchema, { phase: 1, elapsedGameMs: 1000, sips: 1, viewSuspended: true, illnessSequence: 0n }),
      },
    }];
    socket.receive({ case: 'ownerSnapshot', value: { ...clubBase, sequence: 6n, appliedRequest: 5n, domains: suspendedDomain } });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 5n, status: 1, ownerSequence: 6n } });

    game.resize({ width: 1180, height: 820 });
    game.run(200);
    expect(socket.intents().filter((intent) => intent.body.case === 'hydrationContinue')).toHaveLength(1);
  });

  it('shows managed School No. 98 complete close control and deduplicates cafe wash rendering', () => {
    const { game, socket } = startManaged({ room: 'school98', from: 'avlabariStreet', schoolArea: 'classroomA', kimonoOn: true });
    const completeSnapshot = ownerInit({
      sequence: 1n,
      gameTimeMs: 860_000,
      place: {
        room: 'school98A',
        instance: 'school98-a',
        width: 800,
        floorY: 580,
        minX: 100,
        maxX: 700,
        targets: [],
        seats: [],
        npcs: [],
      },
      domains: [{
        value: {
          case: 'school',
          value: create(SchoolStateSchema, {
            revision: 5n,
            arrival: 2,
            area: 3,
            returnRoute: 3,
            entryArea: 2,
            phase: 7,
            lessonIndex: 0,
            completed: 1,
            revisionMode: false,
            serving: false,
          }),
        },
      }],
    });
    attach(socket, completeSnapshot);
    game.run(40);
    expect(game.words()).toContain(TEXTS.en.bjj.close);
    game.text(TEXTS.en.bjj.close);
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'schoolClose', value: { expectedRevision: 5n } });

    const cafeBase = ownerInit({
      sequence: 2n,
      appliedRequest: 1n,
      entry: 1n,
      gameTimeMs: 860_000,
      place: {
        room: 'school98Cafe',
        instance: 'school98-cafe',
        width: 800,
        floorY: 580,
        minX: 100,
        maxX: 700,
        targets: [],
        seats: [],
        npcs: [],
      },
      core: { ...BASE_CORE, wash: { part: 1, elapsedMs: 500 } },
      domains: [{
        value: {
          case: 'school',
          value: create(SchoolStateSchema, {
            revision: 6n,
            arrival: 2,
            area: 5,
            returnRoute: 3,
            entryArea: 2,
            phase: 1,
            completed: 1,
            revisionMode: false,
            serving: false,
          }),
        },
      }],
    });
    socket.receive({ case: 'ownerSnapshot', value: cafeBase });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 1n, status: 1, ownerSequence: 2n } });
    game.run(40);
    expect(game.shown().filter((node) => node.kind === 'graphics' && node.depth === 0.5)).toHaveLength(1);
    socket.receive({ case: 'ownerSnapshot', value: { ...cafeBase, sequence: 3n, core: { ...BASE_CORE, wash: undefined } } });
    game.run(40);
    expect(game.shown().filter((node) => node.kind === 'graphics' && node.depth === 0.5)).toHaveLength(0);
  });

  it('restricts managed hands to active rest target, hides cooking stove hand, and stops retrying refused edit-profile and resume', () => {
    const { game, socket } = startManaged({ room: 'bedroom' });
    const restingSnapshot = ownerInit({
      sequence: 1n,
      place: {
        room: 'bedroom',
        instance: 'bedroom-1',
        width: 800,
        floorY: 580,
        minX: 100,
        maxX: 700,
        targets: [target('bed', 360), target('door', 400)],
        seats: [],
        npcs: [],
      },
      actor: { worldX: 400, floorY: 580, pose: 1, direction: 0, kimonoOn: true },
      core: { ...BASE_CORE, rest: { kind: 2, preRestX: 400, toiletOpen: false } },
    });
    attach(socket, restingSnapshot);
    game.run(40);
    const doorHand = handPlace('door', game.window.width, game.window.height);
    expect(game.shown().some((node) => node.kind === 'circle' && node.interactive && Math.hypot(node.x - doorHand.x, node.y - doorHand.y) < 1)).toBe(false);
    game.key('Space');
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'useTarget', value: { targetId: 'bed' } });

    const kitchenCooking = ownerInit({
      sequence: 2n,
      appliedRequest: 1n,
      entry: 1n,
      gameTimeMs: 480_000,
      place: {
        room: 'kitchen',
        instance: 'kitchen-1',
        width: 800,
        floorY: 580,
        minX: 100,
        maxX: 700,
        targets: [target('stove', 400)],
        seats: [],
        npcs: [],
      },
      core: { ...BASE_CORE, cooking: { dish: 2, readyAtGameMs: 485_000 } },
    });
    socket.receive({ case: 'ownerSnapshot', value: kitchenCooking });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 1n, status: 1, ownerSequence: 2n } });
    game.run(40);
    const stoveHand = handPlace('stove', game.window.width, game.window.height);
    expect(game.shown().some((node) => node.kind === 'circle' && node.interactive && Math.hypot(node.x - stoveHand.x, node.y - stoveHand.y) < 1)).toBe(false);

    game.button('settings');
    socket.receive({ case: 'ownerSnapshot', value: { ...kitchenCooking, sequence: 3n, appliedRequest: 2n, paused: true } });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 2n, status: 1, ownerSequence: 3n } });
    game.text('Done');
    expect(socket.intents().filter((intent) => intent.body.case === 'editProfile')).toHaveLength(1);
    socket.receive({ case: 'ownerSnapshot', value: { ...kitchenCooking, sequence: 4n, appliedRequest: 3n, paused: true } });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 3n, status: 2, refusal: 8, ownerSequence: 4n } });
    expect(socket.intents().filter((intent) => intent.body.case === 'resume')).toHaveLength(1);
    socket.receive({ case: 'ownerSnapshot', value: { ...kitchenCooking, sequence: 5n, appliedRequest: 4n, paused: true } });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 4n, status: 2, refusal: 8, ownerSequence: 5n } });
    game.run(120);
    expect(socket.intents().filter((intent) => intent.body.case === 'editProfile')).toHaveLength(1);
    expect(socket.intents().filter((intent) => intent.body.case === 'resume')).toHaveLength(1);
  });

  it('routes managed Isani shopping takes through server authority, hides hands while open, persists across exit, and handles refusals', () => {
    const { game, socket } = startManaged({ room: 'isaniShopping', from: 'isaniSight', kimonoOn: true });
    const shopPlace = {
      room: 'isaniShopping',
      instance: 'isani-shopping',
      width: 800,
      floorY: 580,
      minX: 100,
      maxX: 700,
      targets: [target('shopCounter', 400), target('leftDoor', 320)],
      seats: [],
      npcs: [],
    };
    const busySnapshot = ownerInit({
      sequence: 1n,
      place: shopPlace,
      inventory: {
        slots: [{ index: 0, item: 'apple', sourceId: 'kitchen.fridge.apple' }],
        selected: 0,
        using: { slot: 0, elapsedMs: 300 },
      },
    });
    attach(socket, busySnapshot);
    game.run(40);
    const scale = roomScale(game.window.width, game.window.height);
    const left = (game.window.width - 800 * scale) / 2;
    const handCircleAt = (worldX: number) =>
      game.shown().find((node) => node.kind === 'circle' && node.interactive && Math.abs(node.x - (left + worldX * scale)) < 1);

    const counterHand = handCircleAt(400);
    assert(counterHand !== undefined);
    expect(handCircleAt(320)).toBeDefined();
    game.tap(counterHand);
    expect(showNotice).toHaveBeenCalledWith('inventoryBusy');
    expect(game.words()).not.toContain(TEXTS.en.shop.take);
    expect(socket.intents()).toHaveLength(0);

    const idleShop = ownerInit({ sequence: 2n, place: shopPlace, inventory: { slots: [] } });
    socket.receive({ case: 'ownerSnapshot', value: idleShop });
    game.run(40);

    game.key('ArrowRight');
    game.run(40);
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'move', value: { direction: 1 } });
    socket.receive({ case: 'ownerSnapshot', value: { ...idleShop, sequence: 3n, appliedRequest: 1n, actor: { ...idleShop.actor, direction: 1 } } });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 1n, status: 1, ownerSequence: 3n } });

    const openHand = handCircleAt(400);
    assert(openHand !== undefined);
    game.tap(openHand);
    expect(game.words()).toContain(TEXTS.en.shop.take);
    expect(handCircleAt(400)).toBeUndefined();
    expect(handCircleAt(320)).toBeUndefined();

    game.run(40);
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'move', value: { direction: 0 } });
    socket.receive({ case: 'ownerSnapshot', value: { ...idleShop, sequence: 4n, appliedRequest: 2n } });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 2n, status: 1, ownerSequence: 4n } });

    game.text(TEXTS.en.inventory.items.apple);
    game.text(TEXTS.en.shop.take);
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'useTarget', value: { targetId: 'shopApple' } });
    expect(game.words()).toContain(TEXTS.en.shop.take);

    const withApple = ownerInit({
      sequence: 5n,
      appliedRequest: 3n,
      place: shopPlace,
      inventory: { slots: [{ index: 0, item: 'apple' }], selected: 0 },
    });
    socket.receive({ case: 'ownerSnapshot', value: withApple });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 3n, status: 1, ownerSequence: 5n } });
    game.run(40);
    expect(game.words()).not.toContain(TEXTS.en.shop.take);
    expect(handCircleAt(400)).toBeDefined();
    expect(game.checkpoint()).toEqual({ slots: [{ item: 'apple' }, null, null, null], selected: 0 });

    const exitedSight = ownerInit({
      sequence: 6n,
      appliedRequest: 3n,
      entry: 1n,
      place: {
        room: 'isaniSight',
        instance: 'isani-sight',
        width: 3200,
        floorY: 580,
        minX: 100,
        maxX: 3100,
        targets: [],
        seats: [],
        npcs: [],
      },
      actor: { worldX: 600, floorY: 580, pose: 1, direction: 0, kimonoOn: true },
      inventory: withApple.inventory,
    });
    socket.receive({ case: 'ownerSnapshot', value: exitedSight });
    game.run(40);
    expect(game.room()).toBe('isaniSight');
    expect(game.checkpoint()).toEqual({ slots: [{ item: 'apple' }, null, null, null], selected: 0 });

    const fullBagShop = ownerInit({
      sequence: 7n,
      appliedRequest: 3n,
      entry: 2n,
      place: shopPlace,
      inventory: {
        slots: [
          { index: 0, item: 'apple' },
          { index: 1, item: 'milk' },
          { index: 2, item: 'plate', sourceId: 'kitchen.wallCabinet.plate' },
          { index: 3, item: 'mug', sourceId: 'kitchen.baseCabinet.mug' },
        ],
        selected: 0,
      },
    });
    socket.receive({ case: 'ownerSnapshot', value: fullBagShop });
    game.run(40);
    expect(game.room()).toBe('isaniShopping');

    const fullCounterHand = handCircleAt(400);
    assert(fullCounterHand !== undefined);
    game.tap(fullCounterHand);
    game.text(TEXTS.en.inventory.items.milk);
    game.text(TEXTS.en.shop.take);
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'useTarget', value: { targetId: 'shopMilk' } });

    socket.receive({ case: 'ownerSnapshot', value: { ...fullBagShop, sequence: 8n, appliedRequest: 4n } });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 4n, status: 2, refusal: 5, ownerSequence: 8n } });
    game.run(40);
    expect(showNotice).toHaveBeenCalledWith('inventoryFull');
    expect(game.checkpoint()).toEqual({
      slots: [
        { item: 'apple' },
        { item: 'milk' },
        { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' },
        { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' },
      ],
      selected: 0,
    });
  });

  it('advances sceneElapsedMs in managed mode, emits running move intents for Ctrl+Arrow and touch double-tap, and drives runningGait', () => {
    const { game, socket, rawKey } = startManaged({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    const streetPlace = {
      room: 'samgoriStreet',
      instance: 'samgori-street',
      width: 3200,
      floorY: 580,
      minX: 100,
      maxX: 3100,
      targets: [],
      seats: [],
      npcs: [],
    };
    const base = ownerInit({
      sequence: 1n,
      place: streetPlace,
      actor: { worldX: 600, floorY: 580, pose: 1, direction: 0, kimonoOn: true, running: false },
    });
    attach(socket, base);
    game.run(40);

    let seq = 2n;
    const ackMove = (direction: number, running: boolean) => {
      const latest = socket.intents().at(-1);
      assert(latest !== undefined && latest.body.case === 'move');
      const next = ownerInit({
        sequence: seq,
        appliedRequest: latest.request,
        place: streetPlace,
        actor: { worldX: 600, floorY: 580, pose: 1, direction, kimonoOn: true, running },
      });
      socket.receive({ case: 'ownerSnapshot', value: next });
      socket.receive({ case: 'intentResult', value: { generation: 1n, request: latest.request, status: 1, ownerSequence: seq } });
      seq += 1n;
      return latest.body.value;
    };

    const gaitSpy = vi.mocked(runningGait);
    gaitSpy.mockClear();

    rawKey('ArrowRight', 'keydown', { ctrlKey: false });
    game.run(40);
    expect(ackMove(1, false)).toMatchObject({ direction: 1, running: false });
    game.run(40);
    expect(gaitSpy).not.toHaveBeenCalled();

    rawKey('ControlLeft', 'keydown', { ctrlKey: true });
    game.run(40);
    expect(ackMove(1, true)).toMatchObject({ direction: 1, running: true });
    game.run(40);
    expect(gaitSpy).toHaveBeenCalled();

    rawKey('ControlLeft', 'keyup', { ctrlKey: false });
    game.run(40);
    expect(ackMove(1, false)).toMatchObject({ direction: 1, running: false });
    gaitSpy.mockClear();
    game.run(40);
    expect(gaitSpy).not.toHaveBeenCalled();

    rawKey('ArrowRight', 'keyup', { ctrlKey: false });
    game.run(40);
    expect(ackMove(0, false)).toMatchObject({ direction: 0, running: false });

    game.button('right', 'pointerdown', true);
    game.run(40);
    expect(ackMove(1, false)).toMatchObject({ direction: 1, running: false });
    game.run(60);
    game.button('right', 'pointerup', true);
    game.run(40);
    expect(ackMove(0, false)).toMatchObject({ direction: 0, running: false });
    game.run(40);

    game.button('right', 'pointerdown', true);
    game.run(40);
    expect(ackMove(1, true)).toMatchObject({ direction: 1, running: true });
    gaitSpy.mockClear();
    game.run(40);
    expect(gaitSpy).toHaveBeenCalled();

    game.button('right', 'pointerup', true);
    game.run(40);
    expect(ackMove(0, false)).toMatchObject({ direction: 0, running: false });

    game.run(400);
    game.button('right', 'pointerdown', true);
    game.run(40);
    expect(ackMove(1, false)).toMatchObject({ direction: 1, running: false });
    game.button('right', 'pointerup', true);
  });

  it('toggles free hands via bar tap and desktop slot keys in managed mode, keeps desktop slot numbers clear of freeHandsHint, and refuses while busy', () => {
    const { game, socket } = startManaged({ room: 'bedroom', from: 'hall', kimonoOn: true });
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === '(pointer: fine)' }));
    const slots = [
      { index: 0, item: 'towel', sourceId: 'toilet.wardrobe.towel' },
      { index: 1, item: 'apple', sourceId: 'kitchen.fridge.apple' },
      { index: 2, item: 'plate', sourceId: 'kitchen.wallCabinet.plate' },
      { index: 3, item: 'mug', sourceId: 'kitchen.baseCabinet.mug' },
    ];
    const base = ownerInit({
      sequence: 1n,
      inventory: { slots, selected: 0 },
    });
    attach(socket, base);

    const boundsOf = (node: { readonly x: number; readonly y: number; readonly displayWidth: number; readonly displayHeight: number; readonly originX: number; readonly originY: number }) => ({
      left: node.x - node.originX * node.displayWidth,
      right: node.x + (1 - node.originX) * node.displayWidth,
      top: node.y - node.originY * node.displayHeight,
      bottom: node.y + (1 - node.originY) * node.displayHeight,
    });
    const overlaps = (a: ReturnType<typeof boundsOf>, b: ReturnType<typeof boundsOf>) =>
      a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

    for (const size of [{ width: 1180, height: 820 }, { width: 820, height: 1180 }, { width: 1280, height: 720 }] as const) {
      game.resize(size);
      game.run(40);
      const hint = game.shown().find((node) => node.kind === 'text' && node.text === TEXTS.en.inventory.freeHandsHint);
      assert(hint !== undefined);
      const hintBox = boundsOf(hint);
      expect(hintBox.top).toBeGreaterThanOrEqual(0);
      expect(hintBox.bottom).toBeLessThanOrEqual(size.height);
      for (const label of ['1', '2', '3', '4'] as const) {
        const num = game.shown().find((node) => node.kind === 'text' && node.text === label);
        assert(num !== undefined);
        const numBox = boundsOf(num);
        expect(hintBox.bottom <= numBox.top || hintBox.top >= numBox.bottom).toBe(true);
      }
      const dryLabel = game.shown().find((node) => node.kind === 'text' && node.text === TEXTS.en.inventory.dry);
      assert(dryLabel !== undefined);
      const dryHit = game.shown().find((node) => node.kind === 'rectangle' && node.interactive && node.x === dryLabel.x && node.y === dryLabel.y);
      assert(dryHit !== undefined);
      expect(overlaps(hintBox, boundsOf(dryHit))).toBe(false);
    }

    const slot0Box = inventoryLayout(game.window.width, game.window.height)[0];
    assert(slot0Box !== undefined);
    const slot0Center = { x: slot0Box.x + slot0Box.width / 2, y: slot0Box.y + slot0Box.height / 2 };

    game.tap(slot0Center);
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'selectSlot', value: { slot: 0 } });
    socket.receive({ case: 'ownerSnapshot', value: { ...base, sequence: 2n, appliedRequest: 1n, inventory: { slots } } });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 1n, status: 1, ownerSequence: 2n } });
    game.run(40);
    expect(game.words()).not.toContain(TEXTS.en.inventory.freeHandsHint);
    expect(game.words()).toContain(`${TEXTS.en.inventory.title} · ${TEXTS.en.inventory.empty}`);
    expect(game.checkpoint()).toEqual({
      slots: [
        { item: 'towel', sourceId: 'toilet.wardrobe.towel' },
        { item: 'apple', sourceId: 'kitchen.fridge.apple' },
        { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' },
        { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' },
      ],
    });

    game.key('Digit1');
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'selectSlot', value: { slot: 0 } });
    socket.receive({ case: 'ownerSnapshot', value: { ...base, sequence: 3n, appliedRequest: 2n, inventory: { slots, selected: 0 } } });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 2n, status: 1, ownerSequence: 3n } });
    game.run(40);
    expect(game.words()).toContain(TEXTS.en.inventory.freeHandsHint);

    game.key('Digit1');
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'selectSlot', value: { slot: 0 } });
    socket.receive({ case: 'ownerSnapshot', value: { ...base, sequence: 4n, appliedRequest: 3n, inventory: { slots } } });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 3n, status: 1, ownerSequence: 4n } });
    game.run(40);
    expect(game.words()).not.toContain(TEXTS.en.inventory.freeHandsHint);
    expect(game.checkpoint()).toEqual({
      slots: [
        { item: 'towel', sourceId: 'toilet.wardrobe.towel' },
        { item: 'apple', sourceId: 'kitchen.fridge.apple' },
        { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' },
        { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' },
      ],
    });

    socket.receive({ case: 'ownerSnapshot', value: { ...base, sequence: 5n, appliedRequest: 3n, inventory: { slots, selected: 0 } } });
    game.run(40);
    game.text(TEXTS.en.inventory.dry);
    const intentsBeforeBusy = socket.intents().length;
    vi.mocked(showNotice).mockClear();

    game.tap(slot0Center);
    expect(showNotice).toHaveBeenCalledWith('inventoryBusy');
    expect(socket.intents()).toHaveLength(intentsBeforeBusy);

    vi.mocked(showNotice).mockClear();
    game.key('Digit1');
    expect(showNotice).toHaveBeenCalledWith('inventoryBusy');
    expect(socket.intents()).toHaveLength(intentsBeforeBusy);

    game.run(1600);

    const usingApple = ownerInit({
      sequence: 6n,
      appliedRequest: 3n,
      inventory: { slots, selected: 1, using: { slot: 1, elapsedMs: 300 } },
    });
    socket.receive({ case: 'ownerSnapshot', value: usingApple });
    game.run(40);

    const slot1Box = inventoryLayout(game.window.width, game.window.height)[1];
    assert(slot1Box !== undefined);
    const slot1Center = { x: slot1Box.x + slot1Box.width / 2, y: slot1Box.y + slot1Box.height / 2 };

    vi.mocked(showNotice).mockClear();
    game.tap(slot1Center);
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'selectSlot', value: { slot: 1 } });
    socket.receive({ case: 'ownerSnapshot', value: { ...usingApple, sequence: 7n, appliedRequest: 4n } });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 4n, status: 2, refusal: 4, ownerSequence: 7n } });
    game.run(20);
    expect(showNotice).toHaveBeenCalledWith('inventoryBusy');
    expect(game.checkpoint()).toMatchObject({ selected: 1 });

    vi.mocked(showNotice).mockClear();
    game.key('Digit2');
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'selectSlot', value: { slot: 1 } });
    socket.receive({ case: 'ownerSnapshot', value: { ...usingApple, sequence: 8n, appliedRequest: 5n } });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 5n, status: 2, refusal: 4, ownerSequence: 8n } });
    game.run(20);
    expect(showNotice).toHaveBeenCalledWith('inventoryBusy');
    expect(game.checkpoint()).toMatchObject({ selected: 1 });
  });

  it('aligns managed School No. 98 target captions with their targets and coordinates cleanly with the complete close button', () => {
    const { game, socket } = startManaged({ room: 'school98', from: 'avlabariStreet', schoolArea: 'classroomA', kimonoOn: true });
    const classroomPlace = {
      room: 'school98A',
      instance: 'school98-a',
      width: 800,
      floorY: 580,
      minX: 100,
      maxX: 700,
      targets: [target('hall', 140), target('teacher', 580)],
      seats: [],
      npcs: [],
    };
    const classroomDomain = (phase: number, revision: bigint, completed: number) => [{
      value: {
        case: 'school' as const,
        value: create(SchoolStateSchema, {
          revision,
          arrival: 2,
          area: 3,
          returnRoute: 3,
          entryArea: 2,
          phase,
          lessonIndex: 0,
          completed,
          revisionMode: false,
          serving: false,
        }),
      },
    }];

    const idleSnapshot = ownerInit({
      sequence: 1n,
      gameTimeMs: 860_000,
      place: classroomPlace,
      actor: { worldX: 580, floorY: 580, pose: 1, direction: 0, kimonoOn: true },
      domains: classroomDomain(1, 5n, 0),
    });
    attach(socket, idleSnapshot);

    const captionHit = (text: string) => {
      const label = game.shown().find((node) => node.kind === 'text' && node.text === text);
      assert(label !== undefined);
      const hit = game.shown().find((node) => node.kind === 'rectangle' && node.interactive && node.x === label.x && node.y === label.y);
      assert(hit !== undefined);
      return {
        left: hit.x - hit.originX * hit.displayWidth,
        right: hit.x + (1 - hit.originX) * hit.displayWidth,
        top: hit.y - hit.originY * hit.displayHeight,
        bottom: hit.y + (1 - hit.originY) * hit.displayHeight,
        centerX: hit.x,
        centerY: hit.y,
      };
    };

    for (const size of [{ width: 1180, height: 820 }, { width: 568, height: 320 }] as const) {
      game.resize(size);
      game.run(40);
      const boxes = schoolRoomBoxes(size.width, size.height);
      const hallCaption = captionHit(TEXTS.en.school.areas.hall);
      const teacherCaption = captionHit(TEXTS.en.school.teacher);
      expect(hallCaption.bottom).toBeLessThanOrEqual(boxes.hall.y + boxes.hall.height / 2 + 0.5);
      expect(teacherCaption.bottom).toBeLessThanOrEqual(boxes.teacher.y + boxes.teacher.height / 2 + 0.5);
      expect(hallCaption.right).toBeLessThanOrEqual(teacherCaption.left - 7.5);
      expect(game.words()).not.toContain(TEXTS.en.bjj.close);
    }

    const teacherBox = captionHit(TEXTS.en.school.teacher);
    game.tap({ x: teacherBox.centerX, y: teacherBox.centerY });
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'schoolUseTarget', value: { expectedRevision: 5n, targetId: 'teacher' } });

    const completeSnapshot = ownerInit({
      sequence: 2n,
      appliedRequest: 1n,
      gameTimeMs: 860_000,
      place: classroomPlace,
      actor: { worldX: 580, floorY: 580, pose: 1, direction: 0, kimonoOn: true },
      domains: classroomDomain(7, 6n, 1),
    });
    socket.receive({ case: 'ownerSnapshot', value: completeSnapshot });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 1n, status: 1, ownerSequence: 2n } });
    game.run(40);
    expect(game.words()).toContain(TEXTS.en.bjj.close);
    expect(game.words()).not.toContain(TEXTS.en.school.areas.hall);
    expect(game.words()).not.toContain(TEXTS.en.school.teacher);

    game.text(TEXTS.en.bjj.close);
    expect(socket.intents().at(-1)?.body).toMatchObject({ case: 'schoolClose', value: { expectedRevision: 6n } });

    const returnedIdle = ownerInit({
      sequence: 3n,
      appliedRequest: 2n,
      gameTimeMs: 860_000,
      place: classroomPlace,
      actor: { worldX: 580, floorY: 580, pose: 1, direction: 0, kimonoOn: true },
      domains: classroomDomain(1, 7n, 1),
    });
    socket.receive({ case: 'ownerSnapshot', value: returnedIdle });
    socket.receive({ case: 'intentResult', value: { generation: 1n, request: 2n, status: 1, ownerSequence: 3n } });
    game.run(40);
    expect(game.words()).not.toContain(TEXTS.en.bjj.close);
    const resumedHall = captionHit(TEXTS.en.school.areas.hall);
    const resumedTeacher = captionHit(TEXTS.en.school.teacher);
    const reviewHit = captionHit(TEXTS.en.school.review);
    const overlaps = (a: typeof resumedHall, b: typeof resumedHall) =>
      a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
    expect(overlaps(reviewHit, resumedHall)).toBe(false);
    expect(overlaps(reviewHit, resumedTeacher)).toBe(false);
  });

  it('says hello instead of the late words when the server goes from the push-ups straight to the warm-up (TECH-227 AC1)', () => {
    const { game, next } = lateInManagedClub();
    expect(game.texts(), 'during the push-ups').toContain(LATE_WORDS.en.girl);
    expect(game.sounds, 'the late voice once').toEqual([TRAINER_LATE.en.girl.key]);

    next(WARM_UP_CLUB);

    expect(game.texts(), 'the warm-up bubble').toContain(HELLO_WORDS.en);
    expect(game.texts(), 'the warm-up bubble').not.toContain(LATE_WORDS.en.girl);
    expect(game.sounds, 'voices').toEqual([TRAINER_LATE.en.girl.key, TRAINER_HELLO.en.key]);
  });

  it('says hello after the push-ups in every language, to a girl and to a boy (TECH-227 AC1)', () => {
    for (const language of ['ka', 'ru', 'uk', 'en'] as const) {
      for (const gender of ['girl', 'boy'] as const) {
        const label = `${language}, ${gender}`;
        const { game, next } = lateInManagedClub({ language, gender });
        next(WARM_UP_CLUB);
        expect(game.texts(), `${label}: the warm-up bubble`).toContain(HELLO_WORDS[language]);
        expect(game.texts(), `${label}: the warm-up bubble`).not.toContain(LATE_WORDS[language][gender]);
        expect(game.sounds, `${label}: voices`).toEqual([TRAINER_LATE[language][gender].key, TRAINER_HELLO[language].key]);
        for (const session of activeSessions.splice(0)) session.destroy();
      }
    }
  });

  it('shows the hello words after the push-ups when no trainer voice could be loaded (TECH-227 AC1)', () => {
    const { game, next } = lateInManagedClub({ hasSounds: false });
    next(WARM_UP_CLUB);
    expect(game.texts(), 'the warm-up bubble').toContain(HELLO_WORDS.en);
    expect(game.texts(), 'the warm-up bubble').not.toContain(LATE_WORDS.en.girl);
  });

  it('never shows the late words through the warm-up, the gathering and the practice after the push-ups (TECH-227 AC2)', () => {
    const { game, next } = lateInManagedClub();
    for (const [step, club] of [['warm-up', WARM_UP_CLUB], ['later warm-up', LATER_WARM_UP_CLUB], ['gathering', GATHERING_CLUB], ['ready', READY_CLUB], ['practice', PRACTICE_CLUB]] as const) {
      next(club);
      game.run(1_000);
      expect(game.texts(), step).not.toContain(LATE_WORDS.en.girl);
    }
  });

  it('never shows the gendered late words to a boy in Russian after the push-ups (TECH-227 AC2)', () => {
    const { game, next } = lateInManagedClub({ language: 'ru', gender: 'boy' });
    expect(game.texts(), 'during the push-ups').toContain(LATE_WORDS.ru.boy);
    for (const [step, club] of [['warm-up', WARM_UP_CLUB], ['later warm-up', LATER_WARM_UP_CLUB], ['gathering', GATHERING_CLUB], ['ready', READY_CLUB]] as const) {
      next(club);
      game.run(1_000);
      expect(game.texts(), step).not.toContain(LATE_WORDS.ru.boy);
    }
  });

  it('shows the start line instead of the late words when the server is past the warm-up after the push-ups (TECH-227 AC3)', () => {
    const { game, next } = lateInManagedClub();
    next(READY_CLUB);
    expect(game.texts(), 'the bubble').toContain(START_WORDS.en);
    expect(game.texts(), 'the bubble').not.toContain(LATE_WORDS.en.girl);
    expect(game.sounds, 'voices').toEqual([TRAINER_LATE.en.girl.key, TRAINER_START.en.key]);
    expect(game.texts(), 'the lesson control').toContain('Practice');
  });

  it('says the start line when the next server state after the push-ups is a running practice (TECH-227 AC3)', () => {
    const { game, next } = lateInManagedClub({ language: 'ka', gender: 'boy' });
    next(PRACTICE_CLUB);
    expect(game.texts(), 'the practice screen').not.toContain(LATE_WORDS.ka.boy);
    expect(game.sounds, 'voices').toEqual([TRAINER_LATE.ka.boy.key, TRAINER_START.ka.key]);
  });

  it('says the hello after the push-ups once while more warm-up states arrive (TECH-227 AC4)', () => {
    const { game, next } = lateInManagedClub();
    for (const warmUpMs of [400, 2_000, 6_000, 12_000, 20_000]) next({ ...WARM_UP_CLUB, warmUpMs });
    expect(game.sounds, 'voices').toEqual([TRAINER_LATE.en.girl.key, TRAINER_HELLO.en.key]);
    expect(game.texts(), 'the warm-up bubble').toContain(HELLO_WORDS.en);
  });

  it('follows the single hello after the push-ups with one start line at the gathering (TECH-227 AC4)', () => {
    const { game, next } = lateInManagedClub();
    next(WARM_UP_CLUB);
    next(LATER_WARM_UP_CLUB);
    next(GATHERING_CLUB);
    next(READY_CLUB);
    expect(game.sounds, 'voices').toEqual([TRAINER_LATE.en.girl.key, TRAINER_HELLO.en.key, TRAINER_START.en.key]);
  });
});
describe('combat target on the game screen', () => {
  const STREET = { room: 'samgoriStreet', instance: 'samgori-street', width: 3200, floorY: 580, minX: 100, maxX: 3100, targets: [], seats: [], npcs: [] };
  const OWNER_X = 600;
  const PEER = 9n;

  function placePeer(socket: ManagedSocket, x: number, sequence: bigint): void {
    socket.receive({ case: 'players', value: { generation: 1n, sequence, entry: 0n,
      players: [{ id: PEER, character: { x: x / STREET.width, pose: 1, gender: 2, age: 30, kimono: 'red', belt: 2 } }] } });
  }

  function streetWithPeer(peerX: number, facing: Facing) {
    const started = startManaged({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
    attach(started.socket, ownerInit({ sequence: 1n, place: STREET, actor: { worldX: OWNER_X, floorY: 580, pose: 1, direction: 0, kimonoOn: true, facing } }));
    started.game.run(40);
    placePeer(started.socket, peerX, 1n);
    started.game.run(40);
    return started;
  }

  function attackTarget({ game, socket, release }: ReturnType<typeof streetWithPeer>): bigint | undefined {
    const { width, height } = game.window;
    const places = combatButtonPlaces(width, height, { jump: buttonLayout(width, height).up, action: pushUpButtonPlace(width, height), inventory: inventoryLayout(width, height) });
    assert(places !== undefined, 'the attack button has a place');
    const before = socket.intents().length;
    game.tap(places.attack);
    release(places.attack);
    game.run(40);
    const sent = socket.intents();
    expect(sent.length, 'one tap on attack sends one intent').toBe(before + 1);
    const body = sent.at(-1)?.body;
    assert(body?.case === 'combatUse', 'the attack sends a combat use');
    return body.value.targetId;
  }

  it('sends a kimono peer standing chest to chest on the right as the attack target', () => {
    expect(attackTarget(streetWithPeer(OWNER_X + 120, Facing.RIGHT)), 'the attack target').toBe(PEER);
  });

  it('sends a kimono peer standing chest to chest on the left as the attack target', () => {
    expect(attackTarget(streetWithPeer(OWNER_X - 120, Facing.LEFT)), 'the attack target').toBe(PEER);
  });

  it('attacks alone when the peer stands past reach and takes it one short step nearer', () => {
    const started = streetWithPeer(OWNER_X + 152, Facing.RIGHT);
    expect(attackTarget(started), 'the target of an attack on a peer past reach').toBeUndefined();
    const request = started.socket.intents().at(-1)?.request;
    assert(request !== undefined);
    started.socket.receive({ case: 'ownerSnapshot', value: ownerInit({ sequence: 2n, appliedRequest: request, place: STREET,
      actor: { worldX: OWNER_X, floorY: 580, pose: 1, direction: 0, kimonoOn: true, facing: Facing.RIGHT } }) });
    started.socket.receive({ case: 'intentResult', value: { generation: 1n, request, status: 1, ownerSequence: 2n } });
    placePeer(started.socket, OWNER_X + 148, 2n);
    started.game.run(40);
    expect(attackTarget(started), 'the target of an attack on a peer one short step ahead').toBe(PEER);
  });

  it('sends an attack in a position to the hold partner and refuses an empty list or a defense with no incoming attack with a notice', () => {
    for (const { top, hold, slot, sent, notice } of [
      { top: true, hold: { attack: 9 }, slot: 'attack', sent: PEER, notice: undefined },
      { top: false, hold: { defense: 6 }, slot: 'attack', sent: undefined, notice: 'combatNoAttack' },
      { top: false, hold: { defense: 6 }, slot: 'defense', sent: undefined, notice: 'combatWaitAttack' },
    ] as const) {
      for (const session of activeSessions.splice(0)) session.destroy();
      vi.restoreAllMocks();
      vi.mocked(showNotice).mockClear();
      const started = startManaged({ room: 'samgoriStreet', from: 'samgori', kimonoOn: true });
      attach(started.socket, ownerInit({ sequence: 1n, place: STREET, actor: { worldX: OWNER_X, floorY: 580, pose: 1, direction: 0, kimonoOn: true, facing: Facing.RIGHT },
        core: { ...BASE_CORE, combat: { attack: 1, defense: 4, hold: { id: 41n, partnerId: PEER, position: 1, top, ...hold } } } }));
      started.game.run(40);
      placePeer(started.socket, OWNER_X + 152, 1n);
      started.game.run(40);
      const { width, height } = started.game.window;
      const places = combatButtonPlaces(width, height, { jump: buttonLayout(width, height).up, action: pushUpButtonPlace(width, height), inventory: inventoryLayout(width, height) });
      assert(places !== undefined, 'the combat buttons have a place');
      const before = started.socket.intents().length;
      started.game.tap(places[slot]);
      started.release(places[slot]);
      started.game.run(40);
      const intents = started.socket.intents().slice(before);
      const where = `${top ? 'top' : 'bottom'} ${slot} in opponent down`;
      if (sent === undefined) {
        expect(intents, `${where}: nothing is sent`).toEqual([]);
        expect(showNotice, `${where}: the notice`).toHaveBeenCalledWith(notice);
      } else {
        const body = intents.at(-1)?.body;
        expect(body?.case === 'combatUse' ? body.value.targetId : undefined, `${where}: the target`).toBe(sent);
      }
    }
  });
});
});

describe('v2-seated-projection', () => {
const TRAIN_SEATS: readonly { readonly seat: TrainSeat; readonly wire: number; readonly worldX: number }[] = [
  { seat: 'seat1', wire: 1, worldX: 220 },
  { seat: 'seat2', wire: 2, worldX: 300 },
  { seat: 'seat3', wire: 3, worldX: 500 },
  { seat: 'seat4', wire: 4, worldX: 580 },
];

const TRAIN_PLACE: PlaceState = {
  room: 'firstTrain',
  instance: 'train-first-480000',
  width: 800,
  floorY: 580,
  minX: 140,
  maxX: 660,
  targets: [],
  seats: TRAIN_SEATS.map(({ seat, worldX }) => ({
    seat,
    occupant: seat === 'seat2' ? 'player' : 'empty',
    ...(seat === 'seat2' ? { publicPlayerId: 7 } : {}),
    anchor: { worldX, floorY: 580 },
  })),
  npcs: [],
};

function stubDisplayObject() {
  const object = {
    x: 0,
    y: 0,
    visible: false,
    setPosition(x: number, y: number) { this.x = x; this.y = y; return this; },
    setDisplaySize() { return this; },
    setScale() { return this; },
    setVisible(visible: boolean) { this.visible = visible; return this; },
    setAlpha() { return this; },
    on() { return this; },
    destroy() { return this; },
  };
  return object;
}

afterEach(() => {
  vi.clearAllTimers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('v2 seated intents, peer decoding, and addOthers projection', () => {
  it('encodes valid v2 sit and stand intents and rejects invalid seats or headers', () => {
    for (const { seat, wire } of TRAIN_SEATS) {
      const encoded = toWireIntent({ kind: 'sit', seat }, { generation: 2, request: 5, entry: 3 });
      expect(encoded?.generation).toBe(2n);
      expect(encoded?.request).toBe(5n);
      expect(encoded?.entry).toBe(3n);
      expect(encoded?.body).toMatchObject({ case: 'sit', value: { seat: wire } });
    }
    const stand = toWireIntent({ kind: 'stand' }, { generation: 2, request: 6, entry: 3 });
    expect(stand?.body).toMatchObject({ case: 'stand', value: {} });
    expect(toWireIntent({ kind: 'sit', seat: 'seat5' as TrainSeat }, { generation: 1, request: 1, entry: 0 })).toBeUndefined();
    expect(toWireIntent({ kind: 'stand' }, { generation: 0, request: 1, entry: 0 })).toBeUndefined();
    expect(toWireIntent({ kind: 'stand' }, { generation: 1, request: 0, entry: 0 })).toBeUndefined();
    expect(toWireIntent({ kind: 'stand' }, { generation: 1, request: 1, entry: -1 })).toBeUndefined();
  });

  it('decodes valid v2 seated peers, school98Cafe seating, and standing transitions through serverMeeting', () => {
    vi.useFakeTimers();
    const { session: meeting, socket } = client();
    try {
      ready(socket);
      const world = {
        room: 'firstTrain',
        instance: 'train-first-480000',
        width: 800,
        floorY: 580,
        minX: 140,
        maxX: 660,
        seats: TRAIN_SEATS.map(({ seat, wire, worldX }) => ({
          seat: wire,
          occupant: seat === 'seat2' ? 1 : 0,
          ...(seat === 'seat2' ? { publicPlayerId: 7 } : {}),
          anchor: { worldX, floorY: 580 },
        })),
      };
      socket.receive({
        players: {
          generation: 1,
          sequence: 1,
          entry: 0,
          world,
          players: [{ id: 7, character: { x: 0.375, pose: 4, seat: 2, gender: 1, age: 30, kimono: 'black', belt: 2, busy: true } }],
        },
      });
      expect(meeting.others()).toEqual([
        { id: 7, x: 0.375, pose: 'sit', seat: 'seat2', gender: 'girl', age: 30, kimono: 'black', belt: 'white', busy: true },
      ]);

      const beforeSeatedFive = socket.sent.length;
      meeting.giveFive(7);
      expect(socket.sent).toHaveLength(beforeSeatedFive);

      socket.receive({
        players: {
          generation: 1,
          sequence: 2,
          entry: 0,
          world: { room: 'school98Cafe', instance: 'school98-cafe', width: 800, floorY: 580, minX: 100, maxX: 700 },
          players: [{ id: 7, character: { x: 0.5, pose: 4, gender: 1, age: 30, kimono: 'black', belt: 2 } }],
        },
      });
      expect(meeting.others()).toEqual([
        { id: 7, x: 0.5, pose: 'sit', gender: 'girl', age: 30, kimono: 'black', belt: 'white' },
      ]);

      socket.receive({
        players: {
          generation: 1,
          sequence: 3,
          entry: 0,
          world: { ...world, seats: world.seats.map((entry) => ({ seat: entry.seat, occupant: 0, anchor: entry.anchor })) },
          players: [{ id: 7, character: { x: 0.375, pose: 1, gender: 1, age: 30, kimono: 'black', belt: 2 } }],
        },
      });
      expect(meeting.others()).toEqual([
        { id: 7, x: 0.375, pose: 'stand', gender: 'girl', age: 30, kimono: 'black', belt: 'white' },
      ]);
      meeting.giveFive(7);
      expect(socket.messages().at(-1)?.intent).toMatchObject({ generation: 1, request: 1, giveFive: { to: 7 } });
    } finally {
      meeting.destroy();
    }
  });

  it('projects addOthers using centered placeState.width, passes seat anchors with rest, and clears rest on stand', () => {
    let players: readonly OtherPlayer[] = [
      { id: 7, x: 0.25, pose: 'stand', gender: 'girl', age: 30, kimono: 'black', belt: 'white' },
    ];
    const shown: Parameters<RoomPerson['show']>[0][] = [];
    const person: RoomPerson = {
      gait: { walkSpeed: 200, jumpHeight: 80, jumpMs: 400, stepMs: 400, stepSwing: 0.5 },
      show: (place) => { shown.push(place); },
      setDepth: () => undefined,
      destroy: () => undefined,
    };
    const stage: OthersStage = {
      loadPerson: () => true,
      addPerson: () => person,
      addHand: () => ({ circle: stubDisplayObject(), drawing: stubDisplayObject() }) as unknown as HandButton,
      addStar: () => stubDisplayObject() as unknown as ReturnType<OthersStage['addStar']>,
      jump: () => true,
    };
    const meeting: Meeting = {
      others: () => players,
      here: () => undefined,
      away: () => undefined,
      giveFive: () => undefined,
      takeFives: () => [],
    };
    const others = addOthers(meeting, stage);
    const width = 1280;
    const height = 720;
    const scale = roomScale(width, height);
    const left = (width - TRAIN_PLACE.width * scale) / 2;
    const peerLook = characterLook('girl', { age: 30 });
    const box = personBox(width, height, peerLook.heightShare);
    const me: StandingPerson = { width, height, heightShare: peerLook.heightShare, offset: 0 };

    others.move(0, { me, isBusy: false, buttons: [], world: TRAIN_PLACE });
    const standing = shown.at(-1);
    expect(standing).toBeDefined();
    expect(standing?.rest).toBeUndefined();
    expect((standing?.x ?? 0) + (standing?.size ?? 0) / 2).toBeCloseTo(left + 0.25 * TRAIN_PLACE.width * scale, 5);
    expect(standing?.y).toBeCloseTo(box.y, 5);

    players = [{ id: 7, x: 0.375, pose: 'sit', seat: 'seat2', gender: 'girl', age: 30, kimono: 'black', belt: 'white', busy: true }];
    others.move(20, { me, isBusy: false, buttons: [], world: TRAIN_PLACE });
    const seated = shown.at(-1);
    const expectedSeatX = left + 300 * scale - box.width / 2;
    const expectedSeatY = (height * TRAIN_PLACE.floorY) / 600 - (box.width * 262) / 400;
    expect(seated?.rest).toBe('seat2');
    expect(seated?.x).toBeCloseTo(expectedSeatX, 5);
    expect(seated?.y).toBeCloseTo(expectedSeatY, 5);
    expect(others.hand()).toBeUndefined();

    players = [{ id: 7, x: 0.375, pose: 'stand', gender: 'girl', age: 30, kimono: 'black', belt: 'white' }];
    others.move(20, { me, isBusy: false, buttons: [], world: TRAIN_PLACE });
    const stoodUp = shown.at(-1);
    expect(stoodUp?.rest).toBeUndefined();
    expect(stoodUp?.y).toBeCloseTo(box.y, 5);
  });
});
});

describe('peer combat facing', () => {
  const street: PlaceState = { room: 'clubStreet', instance: 'club-street', width: 800, floorY: 580, minX: 40, maxX: 760, targets: [], seats: [], npcs: [] };
  const shownObject = () => ({
    setPosition() { return this; }, setDisplaySize() { return this; }, setScale() { return this; },
    setVisible() { return this; }, setAlpha() { return this; }, on() { return this; }, destroy() { return this; },
  });
  it('turns two peers in one exchange toward each other', () => {
    const exchange = (role: 'attacker' | 'defender') => ({ id: 3, role, move: role === 'attacker' ? 'double-leg' as const : 'sprawl' as const,
      phase: 'action' as const, elapsedMs: 1100, durationMs: 1950 });
    const players: readonly OtherPlayer[] = [
      { id: 7, x: 0.4, pose: 'stand', gender: 'girl', age: 30, kimono: 'black', belt: 'white', combat: exchange('attacker') },
      { id: 8, x: 0.43, pose: 'stand', gender: 'boy', age: 30, kimono: 'white', belt: 'white', combat: exchange('defender') },
    ];
    const shows: Parameters<RoomPerson['show']>[0][][] = [];
    const stage: OthersStage = {
      loadPerson: () => true,
      addPerson: () => {
        const shown: Parameters<RoomPerson['show']>[0][] = [];
        shows.push(shown);
        return {
          gait: { walkSpeed: 200, jumpHeight: 80, jumpMs: 400, stepMs: 400, stepSwing: 0.5 },
          show: (place) => { shown.push(place); },
          setDepth: () => undefined,
          destroy: () => undefined,
        };
      },
      addHand: () => ({ circle: shownObject(), drawing: shownObject() }) as unknown as HandButton,
      addStar: () => shownObject() as unknown as ReturnType<OthersStage['addStar']>,
      jump: () => true,
    };
    const meeting: Meeting = { others: () => players, here: () => undefined, away: () => undefined, giveFive: () => undefined, takeFives: () => [] };
    const others = addOthers(meeting, stage);
    const width = 1280;
    const height = 720;
    const me: StandingPerson = { width, height, heightShare: characterLook('girl', { age: 30 }).heightShare, offset: 0 };
    others.move(0, { me, isBusy: false, buttons: [], world: street });
    const fighters = shows.map((shown) => shown.at(-1)).filter((place) => place !== undefined).sort((a, b) => a.x - b.x);
    expect(fighters, 'drawn fighters').toHaveLength(2);
    expect(fighters.map((place) => place.floorPose?.turn), 'facing of the left and the right fighter').toEqual([1, -1]);
  });

  it('draws two peers of one position together on the ground between exchanges', () => {
    const players: readonly OtherPlayer[] = [
      { id: 7, x: 0.4, pose: 'stand', gender: 'girl', age: 30, kimono: 'black', belt: 'white', busy: true, combatHold: { id: 41, position: 'mount', top: true } },
      { id: 8, x: 0.43, pose: 'stand', gender: 'boy', age: 30, kimono: 'white', belt: 'white', busy: true, combatHold: { id: 41, position: 'mount', top: false } },
    ];
    const shows: Parameters<RoomPerson['show']>[0][][] = [];
    const stage: OthersStage = {
      loadPerson: () => true,
      addPerson: () => {
        const shown: Parameters<RoomPerson['show']>[0][] = [];
        shows.push(shown);
        return {
          gait: { walkSpeed: 200, jumpHeight: 80, jumpMs: 400, stepMs: 400, stepSwing: 0.5 },
          show: (place) => { shown.push(place); },
          setDepth: () => undefined,
          destroy: () => undefined,
        };
      },
      addHand: () => ({ circle: shownObject(), drawing: shownObject() }) as unknown as HandButton,
      addStar: () => shownObject() as unknown as ReturnType<OthersStage['addStar']>,
      jump: () => true,
    };
    const meeting: Meeting = { others: () => players, here: () => undefined, away: () => undefined, giveFive: () => undefined, takeFives: () => [] };
    const others = addOthers(meeting, stage);
    const me: StandingPerson = { width: 1280, height: 720, heightShare: characterLook('girl', { age: 30 }).heightShare, offset: 0 };
    others.move(0, { me, isBusy: false, buttons: [], world: street });
    const drawn = shows.map((shown) => shown.at(-1));
    expect(drawn.map((place) => place?.floorPose === undefined), 'standing pictures of the two peers').toEqual([false, false]);
    expect(others.fighters(), 'both peers are fighters of one pair').toHaveLength(2);
  });
});

describe('peer facing side', () => {
  let meeting: FakeMeeting;
  const ATTACK_ALONE = { id: 5, role: 'attacker', move: 'double-leg', phase: 'action', elapsedMs: 1100, durationMs: 1950 } as const;

  beforeEach(() => {
    vi.useFakeTimers();
    meeting = new FakeMeeting();
    meetIn(meeting);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  function peerView(players: readonly OtherPlayer[]) {
    const game = new FakeGame({ room: 'passage', from: 'stationSquare', kimonoOn: true }, { clock: clockAtMinute(9 * 60) });
    meeting.players = players;
    live(game, 500);
    return {
      front: game.pictures(BOY).filter(({ depth }) => depth === -1.5).length,
      side: game.pictures(BOY_MOVING_SIDE).filter(({ depth }) => depth === -1.5).map(({ flipX }) => flipX === true ? 'left' : 'right'),
    };
  }

  it('stands a kimono peer in side view toward the side it faces', () => {
    expect(peerView([{ ...BOY_PLAYER, facing: 'left' }]), 'facing left').toEqual({ front: 0, side: ['left'] });
    expect(peerView([{ ...BOY_PLAYER, facing: 'right' }]), 'facing right').toEqual({ front: 0, side: ['right'] });
  });

  it('stands a kimono peer without a facing side in side view facing right', () => {
    expect(peerView([BOY_PLAYER])).toEqual({ front: 0, side: ['right'] });
  });

  it('turns the move of a lone peer to the side it faces', () => {
    expect(peerView([{ ...BOY_PLAYER, facing: 'left', combat: ATTACK_ALONE }]), 'facing left').toEqual({ front: 0, side: ['left'] });
    expect(peerView([{ ...BOY_PLAYER, facing: 'right', combat: ATTACK_ALONE }]), 'facing right').toEqual({ front: 0, side: ['right'] });
  });
});

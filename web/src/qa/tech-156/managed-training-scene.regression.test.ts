import { create, fromBinary, toBinary, type MessageInitShape } from '@bufbuild/protobuf';
import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import { PASSENGERS } from '../../assets';
import { GAME_CLOCK_KEY, type GameClock } from '../../game-clock';
import { SCENE_GAMEPLAY_KEY, type SceneGameplay } from '../../meet/gameplay';
import { HydrationStateSchema, WholeBottleSchema } from '../../meet/gen/gladius/meet/v2/hydration_pb';
import { ClientFrameSchema, ServerFrameSchema, type OwnerSnapshotSchema } from '../../meet/gen/gladius/meet/v2/meet_pb';
import { SchoolStateSchema } from '../../meet/gen/gladius/meet/v2/school_pb';
import { MEETING_KEY, serverMeeting, type GameSession } from '../../meet/meeting';
import { showNotice } from '../../notices';
import { runningGait } from '../../person-motion';
import { AUTHORITY_UNAVAILABLE } from '../../scenes/item-cue-texts';
import { inventoryLayout } from '../../scenes/inventory-bar';
import { roomScale } from '../../scenes/room-geometry';
import { schoolRoomBoxes } from '../../scenes/school-environment';
import { handPlace, TrainingScene } from '../../scenes/training';
import { TEXTS } from '../../texts';
import { openCombinedGame } from '../inventory/combined-game';

vi.mock('phaser', () => ({
  Scene: class {},
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));
vi.mock('../../notices', async (original) => ({ ...await original<typeof import('../../notices')>(), showNotice: vi.fn() }));
vi.mock('../../person-motion', async (original) => {
  const mod = await original<typeof import('../../person-motion')>();
  return { ...mod, runningGait: vi.fn(mod.runningGait) };
});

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
  const createScene = TrainingScene.prototype.create;
  vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, ...args) {
    keyboard = this.input.keyboard as unknown as { emit: (event: string, payload: unknown) => void };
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
  return { game, socket, session, rawKey };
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
    expect(game.pictures('room-boy-gi')).toHaveLength(1);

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
});

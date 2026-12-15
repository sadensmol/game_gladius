import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import { BELT_GREY_WHITE, BELT_WHITE, KIMONO, WORN_BELT_GREY_WHITE, WORN_BELT_WHITE } from '../../assets';
import { type Belt, KIMONO_COLORS } from '../../character';
import type { Inventory } from '../../inventory';
import type { Pose } from '../../meet/gen/gladius/meet/v1/meet_pb';
import { DISH_PICTURES } from '../../scenes/mcdonalds-dishes';
import { BufferedSocket, EPOCH, installActualSessions, sessionFrame, socketForNewGame, startActualGame } from './actual-integration-game';

vi.mock('phaser', () => ({
  Scene: class {}, Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));

const CAKE = { item: 'cake', sourceId: 'kitchen.fridge.cake' } as unknown as NonNullable<Inventory['slots'][number]>;
const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const PASTA = { item: 'pasta', sourceId: 'kitchen.fridge.pasta' } as const;
const MUG = { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' } as const;
const FULL: Inventory = { slots: [CAKE, PLATE, PASTA, MUG], selected: 0 };
type Game = ReturnType<typeof startActualGame>;
let network: ReturnType<typeof installActualSessions> | undefined;

beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { network?.destroy(); network = undefined; vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function snapshot(game: Game, inventory: Inventory, elapsedMs?: number): void {
  expect(game.checkpoint()).toEqual({ slots: inventory.slots.map((entry) => entry ?? null), selected: inventory.selected,
    ...(elapsedMs === undefined ? {} : { using: { slot: inventory.selected, elapsedMs } }) });
}

function picture(game: Game, key: string, index = 0): void {
  const node = game.shown().filter((node) => node.kind === 'image' && node.key === key)[index];
  assert(node !== undefined, `the actual ${key} option exists`); game.tap({ x: node.x, y: node.y });
}

function editOutfit(game: Game, belt: Belt, colorIndex = 1): void {
  const white = game.shown().find((node) => node.key === BELT_WHITE.key); assert(white !== undefined);
  if (belt === 'none') {
    const none = game.shown().find((node) => node.kind === 'text' && node.text === 'Ø' && node.y === white.y);
    assert(none !== undefined); game.tap(none);
  } else picture(game, belt === 'white' ? BELT_WHITE.key : BELT_GREY_WHITE.key);
  picture(game, KIMONO.key, colorIndex);
}

function wornBelt(game: Game, belt: Belt, kimonoOn = true): void {
  expect(game.shown().some((node) => node.kind === 'image' && /^room-girl-gi(?:-moving-(?:front|side))?$/.test(node.key))).toBe(kimonoOn);
  const belts = [...game.pictures(`room-${WORN_BELT_WHITE.key}`), ...game.pictures(`room-${WORN_BELT_GREY_WHITE.key}`)];
  expect(belts).toHaveLength(belt === 'none' ? 0 : 1);
  if (belt !== 'none') {
    expect(belts[0]?.key).toBe(`room-${belt === 'white' ? WORN_BELT_WHITE.key : WORN_BELT_GREY_WHITE.key}`);
    const body = game.body();
    for (const key of ['x', 'y', 'displayWidth', 'displayHeight', 'angle', 'depth'] as const) expect(belts[0]?.[key]).toBeCloseTo(body[key], 6);
  }
}

function connect(game: Game, before: number) {
  const socket = socketForNewGame(before);
  expect(socket.frames()[0]?.payload.case).toBe('join');
  sessionFrame(socket, 900_000);
  expect(game.clock().worldTime().mode).toBe('shared');
  return socket;
}

function privateWire(socket: BufferedSocket): void {
  for (const bytes of socket.sent) {
    const text = new TextDecoder().decode(bytes);
    for (const entry of FULL.slots) if (entry?.sourceId !== undefined) expect(text).not.toContain(entry.sourceId);
    expect(text).not.toContain('gladius.inventory');
  }
  for (const frame of socket.frames()) if (frame.payload.case === 'here') {
    const character = frame.payload.value.character; assert(character !== undefined);
    expect(Object.keys(character).filter((key) => !['$typeName', 'x', 'pose', 'gender', 'age', 'kimono', 'pushUpMs', 'busy', 'belt'].includes(key))).toEqual([]);
  }
}

describe('actual inventory equipment and shared-state integration', () => {
  it('keeps a full inventory through actual wardrobe equipment belt color edits both settings and movement', () => {
    const game = startActualGame({ room: 'toilet', from: 'bedroom', inventory: FULL });
    snapshot(game, FULL);
    game.use('wardrobe'); game.use('kimono');
    wornBelt(game, 'white'); snapshot(game, FULL);
    for (const belt of ['grey-white', 'none', 'white'] as const) {
      game.button('settings'); editOutfit(game, belt); game.text('Done');
      expect(game.character()).toMatchObject({ belt, kimono: KIMONO_COLORS[1]?.key });
      wornBelt(game, belt); snapshot(game, FULL);
      const before = game.body().x; game.holdKey('ArrowLeft', 100); game.holdKey('ArrowRight', 200);
      expect(game.body().x).not.toBe(before); wornBelt(game, belt); snapshot(game, FULL);
      game.button('gameSettings'); game.run(1000); game.text('Back'); wornBelt(game, belt); snapshot(game, FULL);
    }
    game.use('kimono'); wornBelt(game, 'none', false); snapshot(game, FULL);
  });

  it('refuses invalid outfit settings without losing a partially used slot and resumes only that portion after valid edits', () => {
    const inventory: Inventory = { slots: [PLATE, CAKE, undefined, PASTA], selected: 1 };
    const game = startActualGame({ room: 'kitchen', from: 'hall', inventory, kimonoOn: true });
    snapshot(game, inventory); game.text('Eat'); game.run(400); snapshot(game, inventory, 400);
    game.button('settings'); game.field(0, '   '); editOutfit(game, 'grey-white'); game.text('Done');
    expect(game.current()).toBe('character-setup'); game.run(9000);
    expect(game.character()).toMatchObject({ belt: 'white' }); snapshot(game, inventory, 400);
    game.field(0, 'Nika'); game.text('Done'); wornBelt(game, 'grey-white'); snapshot(game, inventory, 400);
    game.button('gameSettings'); game.run(9000); game.text('Back');
    game.holdKey('ArrowLeft', 100); wornBelt(game, 'grey-white');
    game.run(979); snapshot(game, inventory, 1499); game.run(1);
    snapshot(game, { ...inventory, slots: [PLATE, undefined, undefined, PASTA] });
  });

  it('isolates two private inventories and their source ownership through actual membership signed clock corrections settings and reconnect', () => {
    vi.useFakeTimers(); network = installActualSessions();
    const a = startActualGame({ room: 'kitchen', from: 'hall', kimonoOn: true, inventory: FULL,
      cooking: { dish: 'pie', startedMs: 480_000 }, order: { step: 'served', tray: ['burger', 'cola'], eating: undefined } });
    snapshot(a, FULL); const socketA = connect(a, 0);
    const other: Inventory = { slots: [MUG, undefined, PASTA, undefined], selected: 2 };
    const b = startActualGame({ room: 'bedroom', inventory: other }); snapshot(b, other); const socketB = connect(b, 1);
    expect(a.clock().totalMs()).toBe(b.clock().totalMs());
    expect(a.clock().rebaseMs()).toBeGreaterThan(0);
    a.use('fridge'); expect(a.pictures('room-cake').filter((node) => node.depth !== a.body().depth)).toHaveLength(0); snapshot(a, FULL);
    a.text('Eat'); a.run(400); snapshot(a, FULL, 400); snapshot(b, other);
    a.button('settings'); vi.advanceTimersByTime(1000); sessionFrame(socketA, 900_333, 2); sessionFrame(socketB, 900_333, 2);
    a.run(1000); snapshot(a, FULL, 400); expect(a.clock().totalMs()).toBeGreaterThan(900_000);
    a.text('Done'); a.button('gameSettings'); const before = a.clock().rebaseMs(); socketA.close();
    vi.advanceTimersByTime(1000); const reconnect = socketForNewGame(2);
    sessionFrame(reconnect, 480_000, 1, 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa');
    expect(a.clock().rebaseMs()).toBeLessThan(before); expect(a.clock().rebaseMs()).toBeLessThan(0);
    socketA.receive({ payload: { case: 'session', value: { epoch: EPOCH, sequence: 999n, mode: 2, gameTimeMs: 9_000_000 } } });
    expect(a.clock().totalMs()).toBe(480_000); snapshot(a, FULL, 400); snapshot(b, other);
    a.text('Back'); a.run(1099); snapshot(a, FULL, 1499); a.run(1);
    snapshot(a, { ...FULL, slots: [undefined, PLATE, PASTA, MUG] }); snapshot(b, other);
    expect(a.pictures('room-cake')).toHaveLength(1); expect(a.pictures('room-pie')).toHaveLength(0);
    a.use('leftDoor'); a.run(1000);
    expect(a.transitions.at(-1)?.data).toMatchObject({ order: { step: 'served', tray: ['burger', 'cola'] }, cooking: { dish: 'pie' } });
    for (const socket of [socketA, socketB, reconnect]) {
      expect(socket.frames().some((frame) => frame.payload.case === 'here')).toBe(false); privateWire(socket);
    }
  });

  it('rejects malformed peer input and ignores additive private fields while publishing only the selected rendering appearance', () => {
    vi.useFakeTimers(); network = installActualSessions();
    const inventory: Inventory = { slots: [PLATE, CAKE, PASTA, undefined], selected: 1 };
    const game = startActualGame({ room: 'varketiliStreet', from: 'varketili', inventory, kimonoOn: true });
    snapshot(game, inventory); const socket = connect(game, 0); game.run(20); game.text('Eat'); game.run(400); snapshot(game, inventory, 400);
    socket.receive({ payload: { case: 'players', value: { players: [{ id: 7n, character: { x: 0.5, pose: 1, gender: 2, age: 8, kimono: 'black', belt: 3 } }] } } });
    const session = network.sessions.get(game.clock()); assert(session !== undefined); expect(session.others()).toHaveLength(1);
    const valid = socket.sent.length;
    socket.receive({ payload: { case: 'players', value: { players: [{ id: 7n, character: { x: Number.NaN, pose: 99 as Pose, gender: 2, age: 8, kimono: 'black' } }] } } });
    expect(session.others(), 'invalid character records must not enter the peer state').toEqual([]);
    const secret = new TextEncoder().encode('inventory=stolen;sourceId=kitchen.fridge.cake;selected=3;using=1499');
    // Well-formed unknown envelope tag 20: its payload must never become application or local inventory state.
    socket.receive({ payload: { case: 'players', value: { players: [{ id: 7n, character: { x: 0.5, pose: 1, gender: 2, age: 8, kimono: 'black', belt: 3 } }] } } }, Uint8Array.from([0xa2, 1, secret.length, ...secret]));
    socket.raw(Uint8Array.from([0]));
    snapshot(game, inventory, 400); expect(session.others()).toHaveLength(1);
    game.button('settings'); editOutfit(game, 'grey-white'); game.text('Done'); game.run(20); vi.advanceTimersByTime(100);
    expect(socket.sent.length).toBeGreaterThan(valid);
    const frame = socket.frames().filter((frame) => frame.payload.case === 'here').at(-1); assert(frame?.payload.case === 'here');
    expect(frame.payload.value.character?.belt).toBe(3); privateWire(socket);
    snapshot(game, inventory, 420); game.run(1080); snapshot(game, { ...inventory, slots: [PLATE, undefined, PASTA, undefined] });
  });

  it('keeps real restaurant preparation and remaining portions local across shared clock source changes and settings', () => {
    vi.useFakeTimers(); network = installActualSessions();
    const inventory: Inventory = { slots: [CAKE, PLATE, undefined, undefined], selected: 0 };
    const game = startActualGame({ room: 'mcdonalds', from: 'clubStreet', inventory, kimonoOn: true,
      order: { step: 'cooking', dishes: ['burger', 'cola'], leftMs: 6000 } });
    snapshot(game, inventory); const socket = connect(game, 0); game.text('Eat'); game.run(400); snapshot(game, inventory, 400);
    game.button('gameSettings'); socket.close(); vi.advanceTimersByTime(1000); const next = socketForNewGame(1);
    sessionFrame(next, 480_000, 1, 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'); game.run(9000); snapshot(game, inventory, 400);
    expect(game.pictures(DISH_PICTURES.burger.key)).toHaveLength(0); game.text('Back'); game.run(1099); snapshot(game, inventory, 1499);
    game.run(1); snapshot(game, { ...inventory, slots: [undefined, PLATE, undefined, undefined] });
    game.run(4499); expect(game.pictures(DISH_PICTURES.burger.key)).toHaveLength(0); game.run(1);
    expect(game.pictures(DISH_PICTURES.burger.key)).toHaveLength(1);
    game.use('table'); game.run(400); game.button('settings'); game.run(9000); game.text('Done');
    game.run(1099); expect(game.pictures(DISH_PICTURES.burger.key)).toHaveLength(1);
    game.run(1); expect(game.pictures(DISH_PICTURES.burger.key)).toHaveLength(0); expect(game.pictures(DISH_PICTURES.cola.key)).toHaveLength(1);
    game.use('leftDoor'); game.run(1000);
    expect(game.transitions.at(-1)?.data).toMatchObject({ order: { step: 'served', tray: ['cola'] }, inventory: { slots: [undefined, PLATE, undefined, undefined], selected: 0 } });
    privateWire(socket); privateWire(next);
  });
});

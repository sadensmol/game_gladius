import { create } from '@bufbuild/protobuf';
import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Inventory } from '../../inventory';
import { HydrationStateSchema } from '../../meet/gen/gladius/meet/v2/hydration_pb';
import { onNotice } from '../../notices';
import { handPlace } from '../../scenes/training';
import { TEXTS } from '../../texts';
import { BufferedSocket, installActualSessions, sessionFrame, socketForNewGame, startActualGame, toWireInventory } from '../inventory/actual-integration-game';

vi.mock('phaser', () => ({
  Scene: class {}, Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));

const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const BOTTLE = { item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', remainingSips: 7 } as const;
const BAG: Inventory = { slots: [APPLE, undefined, BOTTLE, undefined], selected: 0 };
const FULL: Inventory = { slots: [APPLE, { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' }, { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' }, { item: 'soap', sourceId: 'toilet.washCabinet.soap' }], selected: 0 };
type Game = ReturnType<typeof startActualGame>;
const notices: string[] = [];
onNotice((notice) => { if (notice !== undefined) notices.push(notice); });
let network: ReturnType<typeof installActualSessions> | undefined;

beforeEach(() => { notices.length = 0; vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { network?.destroy(); network = undefined; vi.clearAllTimers(); vi.useRealTimers(); vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function action(game: Game, label: string): void {
  const node = game.shown().find((node) => node.kind === 'text' && node.text === label);
  if (node !== undefined) game.tap(node);
}

function bottleHand(game: Game, use = true): void {
  const point = handPlace('waterBottle', game.window.width, game.window.height);
  for (let step = 0; step < 400; step += 1) {
    const actor = game.body();
    const center = actor.x + (0.5 - actor.originX) * actor.displayWidth;
    if (Math.abs(center - point.x) < 12) break;
    const direction = center < point.x ? 'right' : 'left';
    game.button(direction); game.run(20); game.button(direction, 'pointerup');
  }
  if (use) game.tap(point);
}

function practice(inventory: Inventory = BAG): Game {
  const game = startActualGame({ room: 'club', from: 'clubStreet', kimonoOn: true, inventory });
  game.until(() => game.words().includes('Practice'));
  if (network === undefined) {
    game.text('Practice');
    game.until(() => game.words().includes('Frame') && game.words().includes('Hip escape'));
  }
  return game;
}

function connect(game: Game, before: number): BufferedSocket {
  const socket = socketForNewGame(before);
  sessionFrame(socket, 2100000);
  expect(game.clock().worldTime().mode).toBe('shared');
  game.text('Practice');
  game.until(() => game.words().includes('Frame') && game.words().includes('Hip escape'));
  return socket;
}

describe('hydration gameplay boundaries', () => {
  it('takes one full kitchen bottle into a free slot through its source action', () => {
    const game = startActualGame({ room: 'kitchen', inventory: { slots: [APPLE, undefined, undefined, undefined], selected: 0 } });
    game.use('fridge'); bottleHand(game);
    expect(game.checkpoint()).toEqual({ slots: [APPLE, { ...BOTTLE, remainingSips: 12 }, null, null], selected: 1 });
    bottleHand(game); bottleHand(game);
    expect(game.checkpoint()).toEqual({ slots: [APPLE, { ...BOTTLE, remainingSips: 12 }, null, null], selected: 1 });
  });

  it('refuses a full-bag bottle pickup without losing possessions or the source water', () => {
    const game = startActualGame({ room: 'kitchen', inventory: FULL });
    game.use('fridge'); bottleHand(game);
    expect(notices).toContain('inventoryFull');
    expect(game.checkpoint()).toEqual({ slots: FULL.slots, selected: 0 });
    game.use('apple'); bottleHand(game);
    expect(game.checkpoint()).toEqual({ slots: [{ ...BOTTLE, remainingSips: 12 }, ...FULL.slots.slice(1)], selected: 0 });
  });

  it('refuses bottle pickup during unfinished food use without changing either source', () => {
    const inventory: Inventory = { ...FULL, slots: [APPLE, undefined, undefined, undefined] };
    const game = startActualGame({ room: 'kitchen', inventory });
    game.use('fridge');
    bottleHand(game, false);
    action(game, 'Eat');
    const point = handPlace('waterBottle', game.window.width, game.window.height);
    game.tap(point);
    expect(notices).toContain('inventoryBusy');
    expect(game.checkpoint()).toMatchObject({ using: { slot: 0, elapsedMs: 0 } });
  });

  it('carries partial bottle contents and hydration progress across a real room transition', () => {
    const hydration = { phase: 'training', elapsedMs: 6000, sips: 2 } as const;
    const game = startActualGame({ room: 'kitchen', from: 'hall', inventory: BAG, hydration });
    game.use('leftDoor'); game.run(600);
    expect(game.transitions.at(-1)?.data).toMatchObject({ inventory: BAG, hydration });
  });

  it('keeps empty water and remaining recovery through both settings and refused saves', () => {
    const inventory: Inventory = { ...BAG, slots: [APPLE, undefined, { ...BOTTLE, remainingSips: 0 }, undefined] };
    const hydration = { phase: 'recovering', remainingMs: 1700, sips: 1 } as const;
    const game = startActualGame({ room: 'kitchen', from: 'hall', inventory, hydration });
    game.refuseSaves(); game.button('settings'); game.run(9000); game.text('Done');
    game.button('gameSettings'); game.run(9000); game.text('Back');
    game.use('leftDoor'); game.run(600);
    expect(game.transitions.at(-1)?.data).toMatchObject({ inventory, hydration });
    expect(game.refusedWrites()).toBeGreaterThan(0);
  });

  it('drinks from an unselected bottle during practice without spending food or granting answers', () => {
    const game = practice();
    action(game, 'Drink');
    expect(game.checkpoint()).toEqual({ slots: [APPLE, null, { ...BOTTLE, remainingSips: 6 }, null], selected: 0 });
    expect(game.words()).toContain(`${TEXTS.en.bjj.turn} 0 / 3`);
  });

  it('refuses an empty practice bottle with the water-empty notice instead of crediting a sip', () => {
    const game = practice({ ...BAG, slots: [APPLE, undefined, { ...BOTTLE, remainingSips: 0 }, undefined] });
    action(game, 'Drink');
    expect(notices).toContain('waterEmpty');
    expect(game.checkpoint()).toEqual({ slots: [APPLE, null, { item: 'waterBottle', sourceId: BOTTLE.sourceId }, null], selected: 0 });
    game.run(36000);
    expect(notices).toContain('dehydrated');
  });

  it('retains the interval across replay and Close and blocks answers during recovery', () => {
    const game = practice();
    action(game, 'Drink'); action(game, 'Drink');
    game.run(18000); game.text('Watch again'); game.text('Close'); game.text('Practice');
    game.run(18000);
    expect(notices).toContain('dehydrated');
    action(game, 'Frame'); game.run(1700);
    expect(game.words()).toContain(`${TEXTS.en.bjj.turn} 0 / 3`);
    game.run(7400); action(game, 'Frame'); game.run(1700);
    expect(game.words()).toContain(`${TEXTS.en.bjj.turn} 1 / 3`);
  });

  it('excludes both shared-time settings spans but retains the earlier eligible half interval', () => {
    vi.useFakeTimers(); network = installActualSessions();
    const game = practice(); const socket = connect(game, 0);
    action(game, 'Drink'); action(game, 'Drink'); action(game, 'Drink');
    sessionFrame(socket, 2106000, 2); game.run(20);
    game.button('settings'); sessionFrame(socket, 2118000, 3); game.run(20); game.text('Done');
    game.button('gameSettings'); sessionFrame(socket, 2130000, 4); game.run(20); game.text('Back');
    sessionFrame(socket, 2135999, 5); game.run(20);
    expect(notices).not.toContain('dehydrated');
    sessionFrame(socket, 2136000, 6); game.run(20);
    expect(notices).not.toContain('dehydrated');
    sessionFrame(socket, 2147999, 7); game.run(20);
    expect(notices).not.toContain('dehydrated');
    sessionFrame(socket, 2148000, 8); game.run(20);
    expect(notices).toContain('dehydrated');
  });

  it('excludes zero-size shared duration and retains partial recovery on return', () => {
    vi.useFakeTimers(); network = installActualSessions();
    const game = practice(); const socket = connect(game, 0);
    sessionFrame(socket, 2112000, 2); game.run(20);
    expect(notices).toContain('dehydrated');
    sessionFrame(socket, 2113000, 3); game.run(20);
    game.resize({ width: 0, height: 0 }); sessionFrame(socket, 2125000, 4); game.run(20);
    game.resize({ width: 1180, height: 820 });
    sessionFrame(socket, 2126999, 5); game.run(20); action(game, 'Frame'); game.run(1700);
    expect(game.words()).toContain(`${TEXTS.en.bjj.turn} 0 / 3`);
    sessionFrame(socket, 2127000, 6); game.run(20); action(game, 'Frame'); game.run(1700);
    expect(game.words()).toContain(`${TEXTS.en.bjj.turn} 1 / 3`);
  });

  it('ignores forward and backward calendar corrections but counts actual shared duration once', () => {
    vi.useFakeTimers(); network = installActualSessions();
    const game = practice(); const socket = connect(game, 0);
    sessionFrame(socket, 2106000, 2); game.run(20);
    socket.close(); vi.advanceTimersByTime(1000); const next = socketForNewGame(1);
    sessionFrame(next, 9000000, 1, 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'); game.run(20);
    next.close(); vi.advanceTimersByTime(1000); const back = socketForNewGame(2);
    sessionFrame(back, 480000, 1, 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'); game.run(20);
    expect(notices).not.toContain('dehydrated');
    sessionFrame(back, 485999, 2, 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'); game.run(20);
    expect(notices).not.toContain('dehydrated');
    sessionFrame(back, 486000, 3, 'bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb'); game.run(20);
    expect(notices).toContain('dehydrated');
  });

  it('does not count duplicate or stale shared snapshots as a second duration', () => {
    vi.useFakeTimers(); network = installActualSessions();
    const game = practice(); const socket = connect(game, 0);
    sessionFrame(socket, 2106000, 2); game.run(20);
    sessionFrame(socket, 2106000, 2); game.run(20);
    sessionFrame(socket, 9999999, 1); game.run(20);
    expect(notices).not.toContain('dehydrated');
    sessionFrame(socket, 2112000, 3); game.run(20);
    expect(notices).toContain('dehydrated');
  });

  it('isolates two connected players drinking and settings while sending only allowed presence fields', async () => {
    vi.useFakeTimers(); network = installActualSessions({ managed: true });
    const a = startActualGame({ room: 'club', from: 'clubStreet', kimonoOn: true, inventory: BAG });
    const socketA = socketForNewGame(0); sessionFrame(socketA, 2100000); a.run(20);
    const b = startActualGame({ room: 'club', from: 'clubStreet', kimonoOn: true, inventory: BAG });
    const socketB = socketForNewGame(1); sessionFrame(socketB, 2100000); b.run(20);
    const sessionB = network.sessions.get(b.clock()); assert(sessionB !== undefined);
    action(a, 'Drink');
    expect(socketA.ackIntent({
      inventory: toWireInventory({ slots: [APPLE, undefined, { ...BOTTLE, remainingSips: 6 }, undefined], selected: 0 }),
      domains: [{ value: { case: 'hydration', value: create(HydrationStateSchema, { phase: 1, elapsedGameMs: 0, sips: 1, viewSuspended: false, illnessSequence: 0n }) } }],
    }).body).toMatchObject({ case: 'hydrationDrink' });
    a.run(20);
    a.button('gameSettings');
    expect(socketA.ackIntent({ paused: true }).body).toMatchObject({ case: 'pause' });
    b.text('Watch again');
    expect(socketB.ackIntent().body).toMatchObject({ case: 'club', value: { action: 3 } });
    sessionFrame(socketA, 2106000, 2); sessionFrame(socketB, 2106000, 2); a.run(20); b.run(20);
    const secret = new TextEncoder().encode(`sourceId=${BOTTLE.sourceId};remainingSips=6`);
    socketB.receive({ payload: { case: 'players', value: { players: [{ id: 11n, character: { x: 0.5, pose: 1, gender: 1, age: 30, kimono: 'blue', belt: 2, busy: true } }] } } }, Uint8Array.from([0xa2, 0x06, secret.length, ...secret]));
    expect(a.clock().totalMs()).toBe(b.clock().totalMs());
    expect(a.checkpoint()).toEqual({ slots: [APPLE, null, { ...BOTTLE, remainingSips: 6 }, null], selected: 0 });
    expect(b.checkpoint()).toEqual({ slots: [APPLE, null, BOTTLE, null], selected: 0 });
    expect(sessionB.others()).toEqual([{ id: 11, x: 0.5, pose: 'stand', gender: 'girl', age: 30, kimono: 'blue', belt: 'white', busy: true }]);
    expect(socketA.intents().map((intent) => intent.body.case)).toEqual(['hydrationDrink', 'pause']);
    expect(socketB.intents().map((intent) => intent.body.case)).toEqual(['club']);
    for (const socket of [socketA, socketB]) {
      const frames = socket.frames();
      expect(frames[0]?.payload.case).toBe('openGame');
      assert(frames[0]?.payload.case === 'openGame' && frames[0].payload.value.request.case === 'create');
      expect(frames[0].payload.value.request.value.inventory?.slots).toMatchObject([
        { index: 0, item: 'apple', sourceId: APPLE.sourceId },
        { index: 2, item: 'waterBottle', sourceId: BOTTLE.sourceId, details: { case: 'waterBottle', value: { remainingSips: 7 } } },
      ]);
      expect(frames.some((frame) => frame.payload.case === 'here')).toBe(false);
      for (const bytes of socket.sent.slice(1)) {
        const text = new TextDecoder().decode(bytes);
        expect(text).not.toContain(BOTTLE.sourceId);
        expect(text).not.toContain('remainingSips');
      }
    }
  });

  it('keeps an empty player refusal and illness separate from a hydrated peer', () => {
    vi.useFakeTimers(); network = installActualSessions();
    const a = practice({ ...BAG, slots: [APPLE, undefined, { ...BOTTLE, remainingSips: 0 }, undefined] }); const socketA = connect(a, 0);
    const b = practice(); const socketB = connect(b, 1);
    action(a, 'Drink');
    expect(notices).toContain('waterEmpty');
    action(b, 'Drink'); action(b, 'Drink'); action(b, 'Drink');
    sessionFrame(socketA, 2112000, 2); a.run(20);
    expect(notices).toContain('dehydrated'); notices.length = 0;
    sessionFrame(socketB, 2112000, 2); b.run(20);
    expect(notices).not.toContain('dehydrated');
    expect(b.checkpoint()).toEqual({ slots: [APPLE, null, { ...BOTTLE, remainingSips: 4 }, null], selected: 0 });
    expect(a.clock().totalMs()).toBe(b.clock().totalMs());
  });
});

import { create, fromBinary, toBinary, type MessageInitShape } from '@bufbuild/protobuf';
import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import { GameClock } from '../../game-clock';
import type { BootstrapSeed } from '../../meet/gameplay';
import { ClientFrameSchema, ServerFrameSchema } from '../../meet/gen/gladius/meet/v2/meet_pb';
import { serverMeeting } from '../../meet/meeting';
import { EPOCH } from '../shared-time/codec';

const APP_SEED: BootstrapSeed = {
  soloTimeMs: 480_000,
  profile: { gender: 'girl', age: 8, kimono: 'black', belt: 'white', homeStop: 'varketili', floor: 1 },
  inventory: { slots: [undefined, undefined, undefined, undefined] },
};

const BASE_OWNER = {
  appliedRequest: 0n,
  entry: 0n,
  place: { room: 'bedroom', instance: 'pr-test', width: 800, floorY: 580, minX: 140, maxX: 660 },
  actor: { worldX: 200, floorY: 580, pose: 1, direction: 0, kimonoOn: false },
  inventory: { slots: [] },
  profile: { gender: 1, age: 8, kimono: 'black', belt: 2, homeStop: 'varketili', floor: 1 },
  core: { rest: { kind: 1 }, restaurant: { step: 1 }, club: { phase: 1, practice: { phase: 1 } } },
} as const;

class V2RosterSocket extends EventTarget {
  static readonly OPEN = 1;
  static readonly CLOSED = 3;
  static all: V2RosterSocket[] = [];
  readyState = 0;
  binaryType = 'blob';
  readonly sent: Uint8Array[] = [];

  constructor(readonly url: string) { super(); V2RosterSocket.all.push(this); }
  send(bytes: Uint8Array): void { assert(this.readyState === V2RosterSocket.OPEN); this.sent.push(Uint8Array.from(bytes)); }
  open(): void { this.readyState = V2RosterSocket.OPEN; this.dispatchEvent(new Event('open')); }
  close(): void { this.readyState = V2RosterSocket.CLOSED; this.dispatchEvent(new Event('close')); }
  receive(payload: MessageInitShape<typeof ServerFrameSchema>['payload']): void {
    this.receiveRaw(toBinary(ServerFrameSchema, create(ServerFrameSchema, { version: 2, payload })));
  }
  receiveRaw(bytes: Uint8Array): void {
    this.dispatchEvent(new MessageEvent('message', { data: Uint8Array.from(bytes).buffer }));
  }
  frames() { return this.sent.map((bytes) => fromBinary(ClientFrameSchema, bytes)); }
}

function attach(socket: V2RosterSocket, generation = 1n, sequence = 1n): void {
  socket.receive({ case: 'session', value: { epoch: EPOCH, sequence: 1n, mode: 2, gameTimeMs: 480_000, generation } });
  socket.receive({
    case: 'ownerSnapshot',
    value: { ...BASE_OWNER, inventory: { slots: [] }, generation, sequence, gameTimeMs: 480_000, resumeCredential: new Uint8Array(32).fill(7) },
  });
  socket.receive({ case: 'openResult', value: { status: generation === 1n ? 1 : 2, generation, ownerSequence: sequence } });
}

const PAGE = { players: [{ id: 1, name: 'Nika' }], nextAfter: 1 };

beforeEach(() => {
  vi.useFakeTimers();
  V2RosterSocket.all = [];
  const store = new Map<string, string>();
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); }, removeItem: (key: string) => { store.delete(key); } });
  vi.stubGlobal('location', new URL('https://game.test/'));
  vi.stubGlobal('WebSocket', V2RosterSocket);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.clearAllTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('browser roster boundary', () => {
  it('publishes only the active name and accepts the requested binary page without changing time', () => {
    const clock = new GameClock();
    const browser = serverMeeting(clock);
    browser.setName('  Nika  ');
    expect(V2RosterSocket.all).toHaveLength(0);
    browser.initialize(APP_SEED);
    browser.start();
    const socket = V2RosterSocket.all[0];
    assert(socket !== undefined);
    socket.open();
    attach(socket);
    browser.requestRoster();
    const sent = socket.frames();
    expect(sent.filter((frame) => frame.payload.case === 'profile').map((frame) => frame.payload.case === 'profile' ? { name: frame.payload.value.name, generation: frame.payload.value.generation } : undefined))
      .toEqual([{ name: 'Nika', generation: 1n }]);
    const firstReq = sent.filter((frame) => frame.payload.case === 'rosterRequest').at(-1);
    assert(firstReq?.payload.case === 'rosterRequest');
    const requestId = firstReq.payload.value.requestId;
    expect(requestId).toBeGreaterThan(0n);
    socket.receive({ case: 'roster', value: { requestId, generation: 1n, players: [{ id: 1n, name: 'Nika' }], nextAfterId: 1n } });
    expect(browser.roster()).toEqual(PAGE);
    const before = clock.worldTime();
    browser.requestRoster(1);
    browser.requestRoster(1);
    const requests = socket.frames().filter((frame) => frame.payload.case === 'rosterRequest').map((frame) => frame.payload.case === 'rosterRequest' ? frame.payload.value : undefined);
    expect(requests).toHaveLength(2);
    expect(requests[1]).toMatchObject({ afterId: 1n, generation: 1n });
    socket.receive({ case: 'roster', value: { requestId: requests[1]?.requestId, generation: 1n, players: [{ id: 2n, name: '' }] } });
    expect(browser.roster()).toEqual({ players: [{ id: 2 }] });
    expect(clock.worldTime()).toEqual(before);
    browser.destroy();
  });

  it('keeps the accepted page when stale duplicate oversized or malformed replies arrive', () => {
    const browser = serverMeeting();
    browser.initialize(APP_SEED);
    browser.start();
    const socket = V2RosterSocket.all[0];
    assert(socket !== undefined);
    socket.open();
    attach(socket);
    browser.requestRoster();
    const firstReq = socket.frames().filter((frame) => frame.payload.case === 'rosterRequest').at(-1);
    assert(firstReq?.payload.case === 'rosterRequest');
    socket.receive({ case: 'roster', value: { requestId: firstReq.payload.value.requestId, generation: 1n, players: [{ id: 1n, name: 'Nika' }], nextAfterId: 1n } });
    expect(browser.roster()).toEqual(PAGE);
    browser.requestRoster(1);
    const nextReq = socket.frames().filter((frame) => frame.payload.case === 'rosterRequest').at(-1);
    assert(nextReq?.payload.case === 'rosterRequest');
    const nextId = nextReq.payload.value.requestId;
    for (const value of [
      { requestId: firstReq.payload.value.requestId, generation: 1n, players: [{ id: 8n, name: 'stale' }] },
      { requestId: nextId, generation: 2n, players: [{ id: 2n, name: 'wrong-gen' }] },
      { requestId: nextId, generation: 1n, players: [{ id: 2n, name: '' }, { id: 2n, name: '' }] },
      { requestId: nextId, generation: 1n, players: Array.from({ length: 21 }, (_, index) => ({ id: BigInt(index + 2), name: '' })) },
      { requestId: nextId, generation: 1n, players: [{ id: 9007199254740992n, name: '' }] },
      { requestId: nextId, generation: 1n, players: [{ id: 2n, name: ' ' }] },
      { requestId: nextId, generation: 1n, players: [{ id: 2n, name: '😀'.repeat(11) }] },
      { requestId: nextId, generation: 1n, players: [{ id: 2n, name: '' }], nextAfterId: 1n },
    ]) {
      socket.receive({ case: 'roster', value });
      expect(browser.roster()).toEqual(PAGE);
    }
    for (const bytes of [new Uint8Array([0]), new Uint8Array(4097), new Uint8Array([8, 2, 194, 1, 2, 8, 0x80])]) {
      socket.receiveRaw(bytes);
      expect(browser.roster()).toEqual(PAGE);
    }
    socket.receive({ case: 'roster', value: { requestId: nextId, generation: 1n, players: [{ id: 2n, name: 'Mariam' }] } });
    expect(browser.roster()).toEqual({ players: [{ id: 2, name: 'Mariam' }] });
    browser.destroy();
  });

  it('clears cached names on disconnect and rejects an old connection after reconnect', () => {
    const browser = serverMeeting();
    browser.setName('Nika');
    browser.initialize(APP_SEED);
    browser.start();
    const old = V2RosterSocket.all[0];
    assert(old !== undefined);
    old.open();
    attach(old, 1n, 1n);
    browser.requestRoster();
    const firstReq = old.frames().filter((frame) => frame.payload.case === 'rosterRequest').at(-1);
    assert(firstReq?.payload.case === 'rosterRequest');
    old.receive({ case: 'roster', value: { requestId: firstReq.payload.value.requestId, generation: 1n, players: [{ id: 1n, name: 'Nika' }] } });
    expect(browser.roster()).toEqual({ players: PAGE.players });
    old.close();
    expect(browser.roster()).toBeUndefined();
    vi.advanceTimersByTime(1_000);
    const current = V2RosterSocket.all[1];
    assert(current !== undefined);
    current.open();
    attach(current, 2n, 2n);
    expect(current.frames().filter((frame) => frame.payload.case === 'profile').map((frame) => frame.payload.case === 'profile' ? { name: frame.payload.value.name, generation: frame.payload.value.generation } : undefined))
      .toEqual([{ name: 'Nika', generation: 2n }]);
    browser.requestRoster();
    const nextReq = current.frames().filter((frame) => frame.payload.case === 'rosterRequest').at(-1);
    assert(nextReq?.payload.case === 'rosterRequest');
    old.receive({ case: 'roster', value: { requestId: nextReq.payload.value.requestId, generation: 2n, players: [{ id: 99n, name: 'ghost' }] } });
    expect(browser.roster()).toBeUndefined();
    current.receive({ case: 'roster', value: { requestId: nextReq.payload.value.requestId, generation: 2n, players: [{ id: 2n, name: 'Nika' }] } });
    expect(browser.roster()).toEqual({ players: [{ id: 2, name: 'Nika' }] });
    browser.stop();
    expect(browser.roster()).toBeUndefined();
    browser.destroy();
  });

  it('expires a withheld roster request on a live shared socket and accepts only its recovery response', () => {
    const browser = serverMeeting();
    browser.initialize(APP_SEED);
    browser.start();
    const socket = V2RosterSocket.all[0];
    assert(socket !== undefined);
    socket.open();
    attach(socket, 1n, 1n);
    browser.requestRoster();
    const initial = socket.frames().filter((frame) => frame.payload.case === 'rosterRequest').at(-1);
    assert(initial?.payload.case === 'rosterRequest');
    expect(initial.payload.value.requestId).toBeGreaterThan(0n);
    socket.receive({ case: 'roster', value: { requestId: initial.payload.value.requestId, generation: 1n, players: [{ id: 1n, name: 'Nika' }], nextAfterId: 1n } });
    expect(browser.roster()).toEqual(PAGE);
    browser.requestRoster(1);
    const expired = socket.frames().filter((frame) => frame.payload.case === 'rosterRequest').at(-1);
    assert(expired?.payload.case === 'rosterRequest');
    expect(expired.payload.value.requestId).toBeGreaterThan(initial.payload.value.requestId);
    expect(expired.payload.value.afterId).toBe(1n);
    let elapsed = 0;
    for (const [index, duration] of [1_000, 1_000, 900].entries()) {
      vi.advanceTimersByTime(duration);
      elapsed += duration;
      socket.receive({ case: 'session', value: { epoch: EPOCH, sequence: BigInt(index + 2), mode: 2, gameTimeMs: 480_000 + Math.floor(elapsed / 3), generation: 1n } });
    }
    vi.advanceTimersByTime(99);
    expect(browser.roster()).toEqual(PAGE);
    vi.advanceTimersByTime(1);
    expect(browser.roster()).toBeUndefined();
    expect(browser.session()?.mode).toBe('shared');
    expect(socket.readyState).toBe(V2RosterSocket.OPEN);
    expect(V2RosterSocket.all).toEqual([socket]);
    browser.requestRoster(1);
    const recovery = socket.frames().filter((frame) => frame.payload.case === 'rosterRequest').at(-1);
    assert(recovery?.payload.case === 'rosterRequest');
    expect(recovery.payload.value.requestId).toBeGreaterThan(expired.payload.value.requestId);
    expect(recovery.payload.value.afterId).toBe(1n);
    socket.receive({ case: 'roster', value: { requestId: expired.payload.value.requestId, generation: 1n, players: [{ id: 2n, name: 'Late' }] } });
    expect(browser.roster()).toBeUndefined();
    socket.receive({ case: 'roster', value: { requestId: recovery.payload.value.requestId, generation: 1n, players: [{ id: 2n, name: 'Mariam' }] } });
    expect(browser.roster()).toEqual({ players: [{ id: 2, name: 'Mariam' }] });
    socket.receive({ case: 'roster', value: { requestId: expired.payload.value.requestId, generation: 1n, players: [{ id: 2n, name: 'Late' }] } });
    expect(browser.roster()).toEqual({ players: [{ id: 2, name: 'Mariam' }] });
    expect(socket.readyState).toBe(V2RosterSocket.OPEN);
    expect(V2RosterSocket.all).toEqual([socket]);
    browser.destroy();
  });
});

import { create, fromBinary, toBinary } from '@bufbuild/protobuf';
import { afterAll, afterEach, assert, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { GameClock } from '../../game-clock';
import type { BootstrapSeed } from '../../meet/gameplay';
import { ClientFrameSchema, ProfileSchema, RosterRequestSchema, ServerFrameSchema } from '../../meet/gen/gladius/meet/v2/meet_pb';
import { serverMeeting } from '../../meet/meeting';
import { CHARACTER } from '../shared-time/codec';
import { Fixture, type Peer } from '../shared-time/fixture';
import { SEED } from '../tech-156/authority-codec';

const APP_SEED: BootstrapSeed = {
  soloTimeMs: 480_000,
  profile: { gender: 'girl', age: 8, kimono: 'black', belt: 'white', homeStop: 'varketili', floor: 1 },
  inventory: { slots: [undefined, undefined, undefined, undefined] },
};
import { frames, open, owner } from '../tech-156/authority-peer';
import { PublicFixture } from '../tech-156/public-fixture';
import { publicOpen, snapshot, through, useTarget } from '../tech-156/public-route';

const fixture = new Fixture();
const production = new PublicFixture();
beforeAll(async () => { await fixture.start(); await production.start(); }, 120_000);
beforeEach(async () => {
  await fixture.reset();
  await production.reset();
  const store = new Map<string, string>();
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); }, removeItem: (key: string) => { store.delete(key); } });
});
afterEach(async () => { vi.unstubAllGlobals(); await fixture.clear(); await production.clear(); });
afterAll(async () => { await fixture.stop(); await production.stop(); });

function sendProfile(peer: Peer, name: string): void {
  const gen = BigInt(owner(peer)?.generation ?? 1);
  peer.socket.send(toBinary(ClientFrameSchema, create(ClientFrameSchema, {
    version: 2,
    payload: { case: 'profile', value: create(ProfileSchema, { name, generation: gen }) },
  })));
}

function sendRosterRequest(peer: Peer, requestId: number, afterId = 0): void {
  const gen = BigInt(owner(peer)?.generation ?? 1);
  peer.socket.send(toBinary(ClientFrameSchema, create(ClientFrameSchema, {
    version: 2,
    payload: { case: 'rosterRequest', value: create(RosterRequestSchema, { requestId: BigInt(requestId), afterId: BigInt(afterId), generation: gen }) },
  })));
}

function latestV2Roster(peer: Peer, requestId: number) {
  for (let index = peer.bytes.length - 1; index >= 0; index -= 1) {
    const bytes = peer.bytes[index];
    if (bytes === undefined) continue;
    const frame = fromBinary(ServerFrameSchema, bytes);
    if (frame.payload.case === 'roster' && Number(frame.payload.value.requestId) === requestId) {
      return {
        requestId: Number(frame.payload.value.requestId),
        players: frame.payload.value.players.map((p) => ({ id: Number(p.id), ...(p.name === '' ? {} : { name: p.name }) })),
        ...(frame.payload.value.nextAfterId !== undefined && frame.payload.value.nextAfterId > 0n ? { nextAfterId: Number(frame.payload.value.nextAfterId) } : {}),
      };
    }
  }
  return undefined;
}

const latestSession = (peer: Peer) => frames(peer).filter((frame) => frame.session !== undefined).at(-1)?.session;

describe('named Go roster', () => {
  it('exchanges names with the real browser session while both games stay private', async () => {
    const peer = await open(fixture);
    sendProfile(peer, 'Nika');
    await expect.poll(() => latestSession(peer)).toMatchObject({ mode: 1 });
    vi.stubGlobal('location', new URL(fixture.address));
    const clock = new GameClock();
    const browser = serverMeeting(clock);
    try {
      browser.setName('  Nika  ');
      browser.initialize(APP_SEED);
      browser.start();
      await expect.poll(() => browser.authority(), { timeout: 2_000 }).toMatchObject({ kind: 'ready' });
      await expect.poll(() => browser.session()).toMatchObject({ mode: 'shared', gameTimeMs: 480_000 });
      browser.away();
      browser.requestRoster();
      await expect.poll(() => browser.roster(), { timeout: 1_000 }).toEqual({ players: [{ id: 1, name: 'Nika' }, { id: 2, name: 'Nika' }] });
      browser.setName('Mariam');
      browser.requestRoster();
      await expect.poll(() => browser.roster(), { timeout: 1_000 }).toEqual({ players: [{ id: 1, name: 'Nika' }, { id: 2, name: 'Mariam' }] });
      expect(browser.others()).toEqual([]);
      expect(peer.bytes.filter((bytes) => fromBinary(ServerFrameSchema, bytes).payload.case !== 'roster').every((bytes) => !new TextDecoder().decode(bytes).includes('Mariam'))).toBe(true);
      expect(clock.shared()).toBe(true);
      expect(clock.totalMs()).toBeGreaterThanOrEqual(480_000);
      expect(clock.totalMs()).toBeLessThan(481_000);
    } finally { browser.destroy(); }
  });

  it('includes unnamed joined games but excludes incomplete handshakes', async () => {
    const reader = await open(fixture);
    sendProfile(reader, 'Nika');
    const older = await open(fixture);
    await expect.poll(() => latestSession(older)).toMatchObject({ mode: 2 });
    await fixture.connect();
    sendRosterRequest(reader, 1);
    await expect.poll(() => latestV2Roster(reader, 1), { timeout: 1_000 }).toEqual({ requestId: 1, players: [{ id: 1, name: 'Nika' }, { id: 2 }] });
  });

  it('preserves the accepted name after an invalid browser edit', async () => {
    await open(fixture);
    vi.stubGlobal('location', new URL(fixture.address));
    const browser = serverMeeting();
    try {
      browser.setName('Nika');
      browser.initialize(APP_SEED);
      browser.start();
      await expect.poll(() => browser.authority(), { timeout: 2_000 }).toMatchObject({ kind: 'ready' });
      browser.setName(' ');
      browser.setName('😀'.repeat(11));
      browser.requestRoster();
      await expect.poll(() => browser.roster(), { timeout: 1_000 }).toEqual({ players: [{ id: 1 }, { id: 2, name: 'Nika' }] });
      expect(browser.session()?.mode).toBe('shared');
    } finally { browser.destroy(); }
  });

  it('reaches all one hundred joined games through bounded ordered pages', async () => {
    const reader = await open(fixture);
    const survivor = await open(fixture);
    const peers = [reader, survivor];
    for (let index = 0; index < 98; index += 1) peers.push(await open(fixture));
    for (const peer of peers) sendProfile(peer, '界'.repeat(20));
    await expect.poll(() => peers.every((peer) => latestSession(peer)?.mode === 2)).toBe(true);
    for (const peer of peers) sendRosterRequest(peer, 100);
    await expect.poll(() => peers.every((peer) => latestV2Roster(peer, 100) !== undefined), { timeout: 2_000 }).toBe(true);
    const ids: number[] = [];
    const worst = toBinary(ServerFrameSchema, create(ServerFrameSchema, {
      version: 2,
      payload: {
        case: 'roster',
        value: {
          requestId: BigInt(Number.MAX_SAFE_INTEGER),
          nextAfterId: BigInt(Number.MAX_SAFE_INTEGER),
          generation: 1n,
          players: Array.from({ length: 20 }, () => ({ id: BigInt(Number.MAX_SAFE_INTEGER), name: '界'.repeat(20) })),
        },
      },
    }));
    expect(worst.byteLength).toBeLessThanOrEqual(4096);
    let afterId = 0;
    for (let requestId = 1; requestId <= 5; requestId += 1) {
      sendRosterRequest(reader, requestId, afterId);
      await expect.poll(() => latestV2Roster(reader, requestId), { timeout: 1_000 }).toMatchObject({ requestId, players: expect.any(Array) });
      const page = latestV2Roster(reader, requestId);
      expect(page?.players).toHaveLength(20);
      expect(page?.players?.every(({ name }) => name === '界'.repeat(20))).toBe(true);
      ids.push(...(page?.players ?? []).map(({ id }) => id));
      afterId = page?.nextAfterId ?? 0;
      expect(afterId).toBe(requestId === 5 ? 0 : requestId * 20);
    }
    expect(ids).toEqual(Array.from({ length: 100 }, (_, index) => index + 1));
    expect(reader.bytes.every((bytes) => bytes.byteLength <= 4096)).toBe(true);
    reader.socket.close();
    await expect.poll(() => reader.closeCode).toBeDefined();
    let requestId = 6;
    sendRosterRequest(survivor, requestId);
    await expect.poll(() => {
      const first = latestV2Roster(survivor, requestId)?.players?.[0];
      if (first?.id === 1) {
        requestId += 1;
        sendRosterRequest(survivor, requestId);
      }
      return first;
    }, { timeout: 1_000 }).toEqual({ id: 2, name: '界'.repeat(20) });
  });

  it.each([
    ['blank name', (gen: bigint) => toBinary(ClientFrameSchema, create(ClientFrameSchema, { version: 2, payload: { case: 'profile', value: create(ProfileSchema, { name: '   ', generation: gen }) } }))],
    ['overlong UTF-16 name', (gen: bigint) => toBinary(ClientFrameSchema, create(ClientFrameSchema, { version: 2, payload: { case: 'profile', value: create(ProfileSchema, { name: '😀'.repeat(11), generation: gen }) } }))],
    ['zero request ID', (gen: bigint) => toBinary(ClientFrameSchema, create(ClientFrameSchema, { version: 2, payload: { case: 'rosterRequest', value: create(RosterRequestSchema, { requestId: 0n, generation: gen }) } }))],
    ['unsafe cursor', (gen: bigint) => toBinary(ClientFrameSchema, create(ClientFrameSchema, { version: 2, payload: { case: 'rosterRequest', value: create(RosterRequestSchema, { requestId: 1n, afterId: 9007199254740992n, generation: gen }) } }))],
  ])('refuses %s with policy status rather than accepting a roster mutation', async (_label, build) => {
    const peer = await open(fixture);
    const gen = BigInt(owner(peer)?.generation ?? 1);
    peer.socket.send(build(gen));
    await expect.poll(() => peer.closeCode, { timeout: 1_000 }).toBe(1008);
  });

  it('rejects forged apartment aliases while preserving joined clock membership', async () => {
    const first = await open(fixture, { ...SEED, profile: { ...SEED.profile, homeStop: 'samgori', floor: 3 } });
    const second = await open(fixture, { ...SEED, profile: { ...SEED.profile, homeStop: 'samgori', floor: 3 } });
    expect(owner(first)?.place.instance).not.toBe(owner(second)?.place.instance);
    expect(frames(first).flatMap((f) => f.players?.players ?? [])).toEqual([]);
    expect(frames(second).flatMap((f) => f.players?.players ?? [])).toEqual([]);
    for (const place of ['bedroom-samgori-3', 'toilet-samgori-3', 'hall-samgori-3', 'kitchen-samgori-3', 'bedroom', 'toilet', 'hall', 'kitchen']) {
      const attacker = await open(fixture);
      attacker.send({ here: { place, entry: 1, character: CHARACTER } });
      await expect.poll(() => attacker.closeCode, { timeout: 1_000 }).toBe(1008);
    }
    expect(latestSession(first)?.mode).toBe(2);
    expect(latestSession(second)?.mode).toBe(2);
  });

  it('classifies invalid public identities as Away rather than matching equal attacker strings', async () => {
    const enterCorridor = async (peer: Peer): Promise<void> => {
      await through(production, peer, 'toiletDoor', 'toilet');
      await useTarget(production, peer, 'wardrobe');
      await useTarget(production, peer, 'kimono');
      await through(production, peer, 'leftDoor', 'bedroom');
      await through(production, peer, 'door', 'hall');
      await through(production, peer, 'door', 'kitchen');
      await through(production, peer, 'door', 'corridor');
    };
    const samgoriFloor3 = await publicOpen(production, { homeStop: 'samgori', floor: 3 });
    const samgoriFloor4 = await publicOpen(production, { homeStop: 'samgori', floor: 4 });
    const isaniFloor3 = await publicOpen(production, { homeStop: 'isani', floor: 3 });
    const samgoriFloor3Peer = await publicOpen(production, { homeStop: 'samgori', floor: 3 });
    for (const peer of [samgoriFloor3, samgoriFloor4, isaniFloor3, samgoriFloor3Peer]) await enterCorridor(peer);
    await expect.poll(() => [snapshot(samgoriFloor3)?.players?.length, snapshot(samgoriFloor3Peer)?.players?.length], { timeout: 2_000 }).toEqual([1, 1]);
    expect(snapshot(samgoriFloor4)?.players ?? []).toEqual([]);
    expect(snapshot(isaniFloor3)?.players ?? []).toEqual([]);
    for (const place of ['corridor-samgori-0', 'ground-nowhere', 'lift-nowhere', 'unknownStreet', 'ft-9007199254740992', 'ft-nan', 'apartment-samgori-3']) {
      const attacker = await open(fixture);
      attacker.send({ here: { place, entry: 1, character: CHARACTER } });
      await expect.poll(() => attacker.closeCode, { timeout: 1_000 }).toBe(1008);
    }
    assert(latestSession(samgoriFloor3)?.mode === 2);
  });
});

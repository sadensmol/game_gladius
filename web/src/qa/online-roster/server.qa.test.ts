import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { GameClock } from '../../game-clock';
import { serverMeeting } from '../../meet/meeting';
import { CHARACTER, clientFrame, serverFrame } from '../shared-time/codec';
import { Fixture } from '../shared-time/fixture';
import { decode, latestRoster } from './codec';

const fixture = new Fixture();
beforeAll(async () => { await fixture.start(); }, 120_000);
beforeEach(async () => { await fixture.reset(); });
afterEach(async () => { vi.unstubAllGlobals(); await fixture.clear(); });
afterAll(async () => { await fixture.stop(); });

describe('named Go roster', () => {
  it('exchanges names with the real browser session while both games stay private', async () => {
    const peer = await fixture.connect();
    peer.send({ join: { soloTimeMs: 480_000 } });
    peer.send({ profile: { name: 'Nika' } });
    await expect.poll(() => peer.latestSession()).toMatchObject({ mode: 1 });
    vi.stubGlobal('location', new URL(fixture.address));
    const clock = new GameClock();
    const browser = serverMeeting(clock);
    try {
      browser.setName('  Nika  ');
      browser.start();
      await expect.poll(() => browser.session()).toMatchObject({ mode: 'shared', gameTimeMs: 480_000 });
      browser.away();
      browser.requestRoster();
      await expect.poll(() => browser.roster(), { timeout: 1_000 }).toEqual({ players: [{ id: 1, name: 'Nika' }, { id: 2, name: 'Nika' }] });
      browser.setName('Mariam');
      browser.requestRoster();
      await expect.poll(() => browser.roster(), { timeout: 1_000 }).toEqual({ players: [{ id: 1, name: 'Nika' }, { id: 2, name: 'Mariam' }] });
      expect(browser.others()).toEqual([]);
      peer.send({ here: { place: 'club', entry: 1, character: CHARACTER } });
      browser.here('club', { x: 0.5, pose: 'stand', gender: 'girl', age: 8, kimono: 'black' });
      await expect.poll(() => peer.latestPlayers()?.players?.length).toBe(1);
      expect(peer.bytes.filter((bytes) => decode(bytes).roster === undefined).every((bytes) => !new TextDecoder().decode(bytes).includes('Mariam'))).toBe(true);
      expect(clock.shared()).toBe(true);
      expect(clock.totalMs()).toBeGreaterThanOrEqual(480_000);
      expect(clock.totalMs()).toBeLessThan(481_000);
    } finally { browser.destroy(); }
  });

  it('includes unnamed joined games but excludes incomplete handshakes', async () => {
    const reader = await fixture.connect();
    reader.send({ join: { soloTimeMs: 480_000 } });
    reader.send({ profile: { name: 'Nika' } });
    const older = await fixture.connect();
    older.send({ join: { soloTimeMs: 480_000 } });
    await expect.poll(() => older.latestSession()).toMatchObject({ mode: 2 });
    await fixture.connect();
    reader.send({ rosterRequest: { requestId: 1 } });
    await expect.poll(() => latestRoster(reader.bytes, 1), { timeout: 1_000 }).toEqual({ requestId: 1, players: [{ id: 1, name: 'Nika' }, { id: 2 }] });
  });

  it('preserves the accepted name after an invalid browser edit', async () => {
    const peer = await fixture.connect();
    peer.send({ join: { soloTimeMs: 480_000 } });
    vi.stubGlobal('location', new URL(fixture.address));
    const browser = serverMeeting();
    try {
      browser.setName('Nika');
      browser.start();
      await expect.poll(() => browser.session()).toMatchObject({ mode: 'shared' });
      browser.setName(' ');
      browser.setName('😀'.repeat(11));
      browser.requestRoster();
      await expect.poll(() => browser.roster(), { timeout: 1_000 }).toEqual({ players: [{ id: 1 }, { id: 2, name: 'Nika' }] });
      expect(browser.session()?.mode).toBe('shared');
    } finally { browser.destroy(); }
  });

  it('reaches all one hundred joined games through bounded ordered pages', async () => {
    const reader = await fixture.connect();
    const survivor = await fixture.connect();
    const peers = [reader, survivor, ...await Promise.all(Array.from({ length: 98 }, () => fixture.connect()))];
    for (const peer of peers) {
      peer.send({ join: { soloTimeMs: 480_000 } });
      peer.send({ profile: { name: '界'.repeat(20) } });
    }
    await expect.poll(() => peers.every((peer) => peer.latestSession()?.mode === 2)).toBe(true);
    for (const peer of peers) peer.send({ rosterRequest: { requestId: 100 } });
    await expect.poll(() => peers.every((peer) => latestRoster(peer.bytes, 100) !== undefined), { timeout: 1_000 }).toBe(true);
    expect(reader).toBeDefined();
    if (!reader) return;
    const ids: number[] = [];
    const worst = serverFrame({ roster: {
      requestId: Number.MAX_SAFE_INTEGER, nextAfterId: Number.MAX_SAFE_INTEGER,
      players: Array.from({ length: 20 }, () => ({ id: Number.MAX_SAFE_INTEGER, name: '界'.repeat(20) })),
    } });
    expect(worst.byteLength).toBeLessThanOrEqual(4096);
    let afterId = 0;
    for (let requestId = 1; requestId <= 5; requestId += 1) {
      reader.send({ rosterRequest: { requestId, afterId } });
      await expect.poll(() => latestRoster(reader.bytes, requestId), { timeout: 1_000 }).toMatchObject({ requestId, players: expect.any(Array) });
      const page = latestRoster(reader.bytes, requestId);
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
    survivor.send({ rosterRequest: { requestId } });
    await expect.poll(() => {
      const first = latestRoster(survivor.bytes, requestId)?.players?.[0];
      if (first?.id === 1) {
        requestId += 1;
        survivor.send({ rosterRequest: { requestId } });
      }
      return first;
    }, { timeout: 1_000 }).toEqual({ id: 2, name: '界'.repeat(20) });
  });

  it.each([
    ['blank name', { profile: { name: '   ' } }],
    ['overlong UTF-16 name', { profile: { name: '😀'.repeat(11) } }],
    ['zero request ID', { rosterRequest: { requestId: 0 } }],
    ['unsafe cursor', { rosterRequest: { requestId: 1, afterId: '9007199254740992' } }],
  ])('refuses %s with policy status rather than accepting a roster mutation', async (_label, payload) => {
    const peer = await fixture.connect();
    peer.send({ join: { soloTimeMs: 480_000 } });
    await expect.poll(() => peer.latestSession()).toMatchObject({ mode: 1 });
    peer.socket.send(Uint8Array.from(clientFrame(payload)));
    await expect.poll(() => peer.closeCode, { timeout: 1_000 }).toBe(1008);
  });

  it('rejects forged apartment aliases while preserving joined clock membership', async () => {
    const first = await fixture.connect();
    const second = await fixture.connect();
    for (const peer of [first, second]) peer.send({ join: { soloTimeMs: 480_000 } });
    for (const [index, place] of ['bedroom-samgori-3', 'toilet-samgori-3', 'hall-samgori-3', 'kitchen-samgori-3', 'bedroom', 'toilet', 'hall', 'kitchen'].entries()) {
      const entry = index + 1;
      for (const peer of [first, second]) peer.send({ here: { place: 'club', entry: 100 + index, character: CHARACTER } });
      await expect.poll(() => [first.latestPlayers()?.players?.length, second.latestPlayers()?.players?.length]).toEqual([1, 1]);
      for (const peer of [first, second]) peer.send({ here: { place, entry, character: CHARACTER } });
      await expect.poll(() => [first.latestPlayers()?.players ?? [], second.latestPlayers()?.players ?? []], { timeout: 1_000 }).toEqual([[], []]);
    }
    expect(first.latestSession()?.mode).toBe(2);
    expect(second.latestSession()?.mode).toBe(2);
  });

  it('classifies invalid public identities as Away rather than matching equal attacker strings', async () => {
    const first = await fixture.connect();
    const second = await fixture.connect();
    for (const peer of [first, second]) peer.send({ join: { soloTimeMs: 480_000 } });
    for (const [index, [a, b]] of [
      ['corridor-samgori-3', 'corridor-samgori-4'], ['corridor-samgori-3', 'corridor-isani-3'],
      ['ground-samgori', 'ground-isani'], ['lift-samgori', 'lift-isani'],
      ['stationSquare', 'stationSquare2'], ['mcdonalds', 'school98'],
      ['ft-480000', 'ft-490000'], ['ft-480000', 'ftb-485000'],
    ].entries()) {
      const entry = 200 + index;
      first.send({ here: { place: a, entry, character: CHARACTER } });
      second.send({ here: { place: b, entry, character: CHARACTER } });
      await expect.poll(() => [first.latestPlayers()?.entry, second.latestPlayers()?.entry]).toEqual([entry, entry]);
      expect([first.latestPlayers()?.players ?? [], second.latestPlayers()?.players ?? []]).toEqual([[], []]);
      second.send({ here: { place: a, entry, character: CHARACTER } });
      await expect.poll(() => [first.latestPlayers()?.players?.length, second.latestPlayers()?.players?.length]).toEqual([1, 1]);
    }
    for (const [index, place] of ['corridor-samgori-0', 'ground-nowhere', 'lift-nowhere', 'unknownStreet', 'ft-9007199254740992', 'ft-nan', 'apartment-samgori-3'].entries()) {
      const entry = index + 1;
      for (const peer of [first, second]) peer.send({ here: { place: 'club', entry: 100 + index, character: CHARACTER } });
      await expect.poll(() => [first.latestPlayers()?.players?.length, second.latestPlayers()?.players?.length]).toEqual([1, 1]);
      for (const peer of [first, second]) peer.send({ here: { place, entry, character: CHARACTER } });
      await expect.poll(() => [first.latestPlayers()?.players ?? [], second.latestPlayers()?.players ?? []], { timeout: 1_000 }).toEqual([[], []]);
    }
    expect(first.latestSession()?.mode).toBe(2);
  });
});

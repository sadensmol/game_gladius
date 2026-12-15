import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { GameClock } from '../../game-clock';
import { serverMeeting } from '../../meet/meeting';
import { encodePlayerMessage } from '../../meet/wire';
import { CHARACTER, clientFrame } from './codec';
import { Fixture, type Peer } from './fixture';
import { badOwnerBoolean, SEED } from '../tech-156/authority-codec';
import { frames as authorityFrames, open, owner, send } from '../tech-156/authority-peer';
import { call, client, ready, SNAPSHOT, view } from '../tech-156/authority-client';

const fixture = new Fixture();
beforeAll(async () => { await fixture.start(); }, 120_000);
beforeEach(async () => { await fixture.reset(); });
afterEach(async () => {
  vi.unstubAllGlobals();
  await fixture.clear();
});
afterAll(async () => { await fixture.stop(); });

describe('real Go binary sessions', () => {
  it('promotes the incumbent calendar across invisible two and three game membership and demotes continuously', async () => {
    const first = await fixture.connect();
    first.send({ join: { soloTimeMs: 480_000 } });
    await expect.poll(() => first.latestSession()).toMatchObject({ mode: 1, gameTimeMs: 480_000 });
    const epoch = first.latestSession()?.epoch;
    expect(epoch).toMatch(/^[0-9a-f]{32}$/);
    const second = await fixture.connect();
    second.send({ join: { soloTimeMs: 9_000_000 } });
    await expect.poll(() => [first.latestSession(), second.latestSession()]).toEqual([
      expect.objectContaining({ epoch, mode: 2, gameTimeMs: 480_000 }),
      expect.objectContaining({ epoch, mode: 2, gameTimeMs: 480_000 }),
    ]);
    await fixture.advance(3_000);
    await expect.poll(() => [first.latestSession()?.gameTimeMs, second.latestSession()?.gameTimeMs], { timeout: 2_000 }).toEqual([481_000, 481_000]);
    first.send({ soloClock: { gameTimeMs: 8_000_000 } });
    second.send({ soloClock: { gameTimeMs: 7_000_000 } });
    const third = await fixture.connect();
    third.send({ join: { soloTimeMs: 6_000_000 } });
    await expect.poll(() => third.latestSession()).toMatchObject({ epoch, mode: 2, gameTimeMs: 481_000 });
    third.socket.close();
    await expect.poll(() => first.latestSession()).toMatchObject({ mode: 2, gameTimeMs: 481_000 });
    second.socket.close();
    await expect.poll(() => first.latestSession()).toMatchObject({ epoch, mode: 1, gameTimeMs: 481_000 });
    first.send({ soloClock: { gameTimeMs: 480_000 } });
    const replacement = await fixture.connect();
    replacement.send({ join: { soloTimeMs: 900_000 } });
    await expect.poll(() => replacement.latestSession()).toMatchObject({ epoch, mode: 2, gameTimeMs: 481_000 });
    await fixture.clear();
    const fresh = await fixture.connect();
    fresh.send({ join: { soloTimeMs: 500_000 } });
    await expect.poll(() => fresh.latestSession()).toMatchObject({ mode: 1, gameTimeMs: 500_000 });
    expect(fresh.latestSession()?.epoch).not.toBe(epoch);
    for (const peer of [first, second, third, replacement]) {
      const sequences = peer.frames.flatMap((frame) => frame.session === undefined ? [] : [frame.session.sequence]);
      expect(sequences.every((value, index) => Number.isSafeInteger(value) && value > (sequences[index - 1] ?? 0))).toBe(true);
      expect(peer.errors).toEqual([]);
    }
  });

  it('hides away peers without removing their clock membership even after repeated away', async () => {
    const first = await fixture.connect();
    first.send({ join: { soloTimeMs: 480_000 } });
    first.send({ here: { place: 'samgori', character: CHARACTER } });
    await expect.poll(() => first.latestSession()).toMatchObject({ mode: 1, gameTimeMs: 480_000 });
    const second = await fixture.connect();
    second.send({ join: { soloTimeMs: 900_000 } });
    second.send({ here: { place: 'samgori', character: CHARACTER } });
    await expect.poll(() => first.latestPlayers()?.players?.length).toBe(1);
    second.send({ away: {} });
    second.send({ away: {} });
    await expect.poll(() => first.latestPlayers()?.players ?? []).toEqual([]);
    await fixture.advance(3_000);
    await expect.poll(() => [first.latestSession(), second.latestSession()], { timeout: 2_000 }).toEqual([
      expect.objectContaining({ mode: 2, gameTimeMs: 481_000 }),
      expect.objectContaining({ mode: 2, gameTimeMs: 481_000 }),
    ]);
    expect(second.socket.readyState).toBe(WebSocket.OPEN);
  });

  it('runs the actual browser session against Go without publishing a public scene', async () => {
    const first = await open(fixture);
    vi.stubGlobal('location', new URL(fixture.address));
    const clock = new GameClock();
    const meeting = serverMeeting(clock);
    try {
      call(meeting, 'initialize', { soloTimeMs: 480_000,
        profile: { gender: 'girl', age: 30, kimono: 'black', belt: 'white', homeStop: 'varketili', floor: 1 },
        inventory: { slots: [undefined, undefined, undefined, undefined] } });
      meeting.start();
      await expect.poll(() => call(meeting, 'authority'), { timeout: 2_000 }).toMatchObject({ kind: 'ready' });
      expect(view(meeting)).toMatchObject({ place: { room: 'bedroom' }, inventory: {} });
      expect(clock.shared()).toBe(true);
      expect(clock.worldTime().mode).toBe('shared');
      expect(Math.abs(clock.totalMs() - 480_000)).toBeLessThanOrEqual(100);
      expect(meeting.others()).toEqual([]);
      expect(authorityFrames(first).flatMap((value) => value.players?.players ?? [])).toEqual([]);
    } finally {
      meeting.destroy();
    }
  });

  it('hands selected and legacy belts from browser Here to Go Players without relaying unknown private text', async () => {
    const observer = await fixture.connect();
    observer.send({ join: { soloTimeMs: 480_000 } });
    observer.send({ here: { place: 'club', entry: 7, character: CHARACTER } });
    const sender = await fixture.connect();
    sender.send({ join: { soloTimeMs: 480_000 } });
    for (const [index, belt] of (['none', 'white', 'grey-white', undefined] as const).entries()) {
      const message = {
        type: 'here', place: 'club', x: 0.5, pose: 'stand', gender: 'girl', age: 8, kimono: 'black',
        ...(belt === undefined ? {} : { belt }), entry: index, name: 'Private child',
      } as const;
      const bytes = encodePlayerMessage(message);
      sender.socket.send(Uint8Array.from(bytes));
      const expectedBelt = belt === undefined ? undefined : index + 1;
      await expect.poll(() => observer.latestPlayers()).toEqual({
        entry: 7, players: [{ id: expect.any(Number), character: { ...CHARACTER, ...(expectedBelt === undefined ? {} : { belt: expectedBelt }) } }],
      });
    }
    const privateText = new TextEncoder().encode('Private child');
    const unknown = new Uint8Array([0xa2, 0x01, privateText.length, ...privateText]);
    const here = clientFrame({ here: { place: 'club', entry: 5, character: { ...CHARACTER, x: 0.7, belt: 0 } } });
    sender.socket.send(new Uint8Array([...here, ...unknown]));
    await expect.poll(() => observer.latestPlayers()?.players?.[0]?.character).toEqual({ ...CHARACTER, x: 0.7 });
    expect(observer.bytes.every((bytes) => !new TextDecoder().decode(bytes).includes('Private'))).toBe(true);
    expect(observer.errors).toEqual([]);
  });

  it('preserves reciprocal movement repetition progress and snapshot-before-five ordering', async () => {
    const first = await fixture.connect();
    first.send({ join: { soloTimeMs: 480_000 } });
    first.send({ here: { place: 'club', entry: 3, character: { ...CHARACTER, x: 0.4 } } });
    const second = await fixture.connect();
    second.send({ join: { soloTimeMs: 480_000 } });
    second.send({ here: { place: 'club', entry: 8, character: { ...CHARACTER, pose: 3, pushUpMs: 350 } } });
    await expect.poll(() => first.latestPlayers()).toMatchObject({ entry: 3, players: [{ character: { ...CHARACTER, pose: 3, pushUpMs: 350 } }] });
    await expect.poll(() => second.latestPlayers()).toMatchObject({ entry: 8, players: [{ character: { ...CHARACTER, x: 0.4 } }] });
    const firstID = second.latestPlayers()?.players?.[0]?.id;
    const secondID = first.latestPlayers()?.players?.[0]?.id;
    second.send({ here: { place: 'club', entry: 8, character: { ...CHARACTER, x: 0.6 } } });
    second.send({ five: { to: firstID } });
    await expect.poll(() => first.frames.filter((frame) => frame.five !== undefined)).toEqual([
      { version: 1, five: { entry: 3, from: secondID } },
    ]);
    const fiveIndex = first.frames.findIndex((frame) => frame.five !== undefined);
    expect(first.frames.slice(0, fiveIndex).filter((frame) => frame.players !== undefined).at(-1)?.players)
      .toMatchObject({ entry: 3, players: [{ id: secondID, character: { ...CHARACTER, x: 0.6 } }] });
  });

  it('bounds public peers to seven reciprocal edges and separates different places', async () => {
    const peers: Peer[] = [];
    for (let index = 0; index < 9; index += 1) {
      const peer = await fixture.connect();
      peer.send({ join: { soloTimeMs: 480_000 } });
      peer.send({ here: { place: 'club', character: { ...CHARACTER, x: index / 10 } } });
      peers.push(peer);
    }
    await expect.poll(() => {
      const snapshots = peers.map((peer) => peer.latestPlayers()?.players ?? []);
      const ids = peers.map((_, index) => snapshots.flat().find(({ character }) => character.x === index / 10)?.id);
      return {
        counts: snapshots.map((players) => players.length),
        currentIdentities: ids.every((id) => id !== undefined && Number.isSafeInteger(id) && id > 0) && new Set(ids).size === peers.length,
        reciprocal: snapshots.every((players, index) => new Set(players.map(({ id }) => id)).size === players.length && players.every((other) => {
          const otherIndex = ids.indexOf(other.id);
          return otherIndex >= 0 && otherIndex !== index && other.character.x === otherIndex / 10 &&
            snapshots[otherIndex]?.some((remote) => remote.id === ids[index] && remote.character.x === index / 10);
        })),
      };
    }, { timeout: 2_000 }).toEqual({ counts: [6, 7, 7, 7, 7, 7, 7, 7, 7], currentIdentities: true, reciprocal: true });
    for (const [index, peer] of peers.entries()) {
      for (const other of peer.latestPlayers()?.players ?? []) {
        const otherIndex = Math.round(other.character.x * 10);
        expect(peers[otherIndex]?.latestPlayers()?.players?.some((remote) => remote.character.x === index / 10)).toBe(true);
      }
    }
    peers[0]?.send({ here: { place: 'bedroom', character: CHARACTER } });
    await expect.poll(() => peers[0]?.latestPlayers()?.players ?? []).toEqual([]);
  });

  it.each([
    ['unsupported version', clientFrame({ version: 2, join: { soloTimeMs: 480_000 } }), 1008],
    ['missing join scalar', clientFrame({ join: {} }), 1008],
    ['unsafe game time', clientFrame({ join: { soloTimeMs: 9_007_199_254_740_992 } }), 1008],
    ['nonfinite game time', clientFrame({ join: { soloTimeMs: Number.NaN } }), 1008],
    ['presence before join', clientFrame({ here: { place: 'club', character: CHARACTER } }), 1008],
    ['field zero', new Uint8Array([0]), 1008],
    ['truncated double', new Uint8Array([8, 1, 18, 2, 9, 0]), 1008],
    ['wrong scalar wire type', new Uint8Array([8, 1, 18, 2, 8, 1]), 1008],
    ['duplicate payload', new Uint8Array([42, 0, ...clientFrame({ join: { soloTimeMs: 480_000 } })]), 1008],
    ['overlong varint', new Uint8Array([8, 0x81, 0, ...clientFrame({ join: { soloTimeMs: 480_000 } }).subarray(2)]), 1008],
    ['oversized frame', new Uint8Array(513), 1009],
    ['legacy JSON text', '{"type":"away"}', 1008],
  ] as const)('refuses %s with the specified websocket policy status', async (_name, bytes, status) => {
    const peer = await fixture.connect();
    peer.socket.send(typeof bytes === 'string' ? bytes : Uint8Array.from(bytes));
    await expect.poll(() => peer.closeCode, { timeout: 2_000 }).toBe(status);
  });

  it('refuses unknown client belt and noncanonical boolean values after a valid join', async () => {
    for (const profile of [
      { ...SEED.profile, belt: 99 }, { ...SEED.profile, age: 2 },
      { ...SEED.profile, gender: 99 },
    ]) {
      const peer = await open(fixture);
      const before = owner(peer);
      send(peer, { intent: { generation: before?.generation, request: 1, entry: before?.entry ?? 0, editProfile: { profile } } });
      await expect.poll(() => peer.closeCode).toBe(1008);
      expect(owner(peer)?.profile).toEqual(before?.profile);
      peer.socket.close();
    }
    const peer = await open(fixture);
    peer.socket.send(new Uint8Array([8, 2, 66, 3, 8, 0x81, 0]));
    await expect.poll(() => peer.closeCode).toBe(1008);
    vi.useFakeTimers();
    const browser = client();
    try {
      ready(browser.socket);
      expect(call(browser.session, 'authority')).toMatchObject({ kind: 'ready' });
      const accepted = view(browser.session);
      browser.socket.raw(badOwnerBoolean({ ...SNAPSHOT, sequence: 2 }));
      browser.socket.receive({ ownerSnapshot: { ...SNAPSHOT, sequence: 2, actor: { ...SNAPSHOT.actor, worldX: Number.POSITIVE_INFINITY } } });
      browser.socket.receive({ ownerSnapshot: { ...SNAPSHOT, sequence: 2, actor: { ...SNAPSHOT.actor, pose: 99, pushUpMs: 601 } } });
      expect(view(browser.session)).toEqual(accepted);
    } finally {
      browser.session.destroy();
      vi.useRealTimers();
    }
  });

  it('refuses a foreign origin rather than treating it as a game', async () => {
    const response = await fetch(`${fixture.address}/probe?foreign=true`);
    expect(Number(await response.text())).toBe(403);
  });

  it('refuses a burst above one hundred messages in five seconds', async () => {
    const peer = await fixture.connect();
    peer.send({ join: { soloTimeMs: 480_000 } });
    for (let index = 0; index < 100; index += 1) peer.send({ soloClock: { gameTimeMs: 480_000 + index } });
    await expect.poll(() => peer.closeCode, { timeout: 2_000 }).toBe(1008);
  });

  it('refuses connection one hundred and one while allowing one hundred physical connections', async () => {
    await Promise.all(Array.from({ length: 100 }, () => fixture.connect()));
    const response = await fetch(`${fixture.address}/probe`);
    expect(Number(await response.text())).toBe(503);
  });
});

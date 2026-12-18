import { afterAll, afterEach, assert, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { GameClock } from '../../game-clock';
import { serverMeeting } from '../../meet/meeting';
import { CHARACTER, clientFrame } from './codec';
import { Fixture, type Peer } from './fixture';
import { badOwnerBoolean, encode, SEED } from '../tech-156/authority-codec';
import { frames as authorityFrames, intent, open, owner, send } from '../tech-156/authority-peer';
import { call, client, ready, SNAPSHOT, view } from '../tech-156/authority-client';
import { PublicFixture } from '../tech-156/public-fixture';
import { approach, commonArea, onlyPeer, platform, publicOpen, readyClub, reciprocal, snapshot, state, through, tick, useTarget, walk } from '../tech-156/public-route';
import { attachBrowser } from '../tech-156/public-browser';

const fixture = new Fixture();
const production = new PublicFixture();
beforeAll(async () => { await fixture.start(); await production.start(); }, 120_000);
beforeEach(async () => { await fixture.reset(); await production.reset(); });
afterEach(async () => {
  vi.unstubAllGlobals();
  await fixture.clear();
  await production.clear();
});
afterAll(async () => { await fixture.stop(); await production.stop(); });

describe('real Go binary sessions', () => {
  it('promotes the incumbent calendar across invisible two and three game membership and demotes continuously', async () => {
    const latestSession = (peer: Peer) => authorityFrames(peer).filter((frame) => frame.session !== undefined).at(-1)?.session;
    const first = await open(fixture, { ...SEED, soloTimeMs: 480_000 });
    await expect.poll(() => latestSession(first)).toMatchObject({ mode: 1, gameTimeMs: 480_000 });
    const epoch = latestSession(first)?.epoch;
    expect(epoch).toMatch(/^[0-9a-f]{32}$/);
    const second = await open(fixture, { ...SEED, soloTimeMs: 9_000_000 });
    await expect.poll(() => [latestSession(first), latestSession(second)]).toEqual([
      expect.objectContaining({ epoch, mode: 2, gameTimeMs: 480_000 }),
      expect.objectContaining({ epoch, mode: 2, gameTimeMs: 480_000 }),
    ]);
    await fixture.advance(3_000);
    expect(await intent(first, { selectSlot: { slot: 1 } })).toMatchObject({ status: 1 });
    expect(await intent(second, { selectSlot: { slot: 1 } })).toMatchObject({ status: 1 });
    await expect.poll(() => [latestSession(first)?.gameTimeMs, latestSession(second)?.gameTimeMs], { timeout: 2_000 }).toEqual([481_000, 481_000]);
    const third = await open(fixture, { ...SEED, soloTimeMs: 6_000_000 });
    await expect.poll(() => latestSession(third)).toMatchObject({ epoch, mode: 2, gameTimeMs: 481_000 });
    third.socket.close();
    await expect.poll(() => latestSession(first)).toMatchObject({ mode: 2, gameTimeMs: 481_000 });
    second.socket.close();
    await expect.poll(() => latestSession(first)).toMatchObject({ epoch, mode: 1, gameTimeMs: 481_000 });
    const replacement = await open(fixture, { ...SEED, soloTimeMs: 900_000 });
    await expect.poll(() => latestSession(replacement)).toMatchObject({ epoch, mode: 2, gameTimeMs: 481_000 });
    await fixture.clear();
    const fresh = await open(fixture, { ...SEED, soloTimeMs: 500_000 });
    await expect.poll(() => latestSession(fresh)).toMatchObject({ mode: 1, gameTimeMs: 500_000 });
    expect(latestSession(fresh)?.epoch).not.toBe(epoch);
    for (const peer of [first, second, third, replacement, fresh]) {
      const sequences = authorityFrames(peer).flatMap((frame) => frame.session === undefined ? [] : [frame.session.sequence]);
      expect(sequences.every((value, index) => Number.isSafeInteger(value) && value > (sequences[index - 1] ?? 0))).toBe(true);
      expect(peer.errors).toEqual([]);
    }
  });

  it('hides away peers without removing their clock membership even after repeated away', async () => {
    const first = await publicOpen(production);
    const second = await publicOpen(production);
    await commonArea(production, first);
    await commonArea(production, second);
    await reciprocal(first, second);
    const browser = await attachBrowser(production, second);
    try {
      await reciprocal(first, browser.observation);
      expect(await intent(first, { selectSlot: { slot: 0 } }, 1)).toMatchObject({ status: 1 });
      await browser.intent({ kind: 'select-slot', slot: 0 });
      const before = state(first).gameTimeMs;
      expect(state(browser.observation).gameTimeMs).toBe(before);
      const pauseRequest = await browser.intent({ kind: 'pause' });
      browser.session.away();
      expect(await browser.intent({ kind: 'pause' }), 'Away is presentation-only, not a hidden additional authoritative Pause').toBe(pauseRequest + 1);
      await expect.poll(() => snapshot(first)?.players?.length ?? -1, { timeout: 2_000, interval: 1 }).toBe(0);
      expect(state(browser.observation).paused).toBe(true);
      expect(browser.session.others()).toEqual([]);
      await production.advance(3000);
      await expect.poll(() => [first, browser.observation].map((peer) => {
        const session = authorityFrames(peer).filter((value) => value.session !== undefined).at(-1)?.session;
        return { mode: session?.mode, time: session?.gameTimeMs };
      }), { timeout: 2_000, interval: 1 }).toEqual([{ mode: 2, time: before + 1000 }, { mode: 2, time: before + 1000 }]);
      expect(browser.clock.shared()).toBe(true);
      expect(browser.socket().readyState).toBe(WebSocket.OPEN);
    } finally { await browser.close(); }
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
    const observer = await publicOpen(production);
    const sender = await publicOpen(production);
    await commonArea(production, observer);
    await commonArea(production, sender);
    await reciprocal(observer, sender);
    const browser = await attachBrowser(production, sender);
    try {
      await reciprocal(observer, browser.observation);
      for (const [belt, number] of [['none', 1], ['white', 2], ['grey-white', 3], [undefined, undefined]] as const) {
        await browser.intent({ kind: 'edit-profile', profile: { gender: 'girl', age: 8, kimono: 'black', homeStop: 'varketili', floor: 1, ...(belt === undefined ? {} : { belt }) } });
        await expect.poll(() => ({ age: onlyPeer(observer).character.age, gender: onlyPeer(observer).character.gender,
          kimono: onlyPeer(observer).character.kimono, belt: onlyPeer(observer).character.belt }), { timeout: 2_000, interval: 1 })
          .toEqual({ age: 8, gender: 1, kimono: 'black', belt: number });
      }
      await tick(production, [observer, browser.observation], 1000);
      const current = state(browser.observation);
      const control = encode('Client', { ownerAck: { generation: current.generation, sequence: current.sequence } });
      const privateText = new TextEncoder().encode('Private child');
      browser.socket().send(new Uint8Array([...control, 0xa2, 0x06, privateText.length, ...privateText]));
      await browser.intent({ kind: 'move', direction: 1 });
      await production.advance(100);
      await browser.intent({ kind: 'move', direction: 0 });
      await expect.poll(() => onlyPeer(observer).character.x, { timeout: 2_000, interval: 1 }).toBeCloseTo(state(browser.observation).actor.worldX / state(browser.observation).place.width, 3);
      expect(observer.bytes.every((bytes) => bytes.length <= 4096 && !new TextDecoder().decode(bytes).includes('Private'))).toBe(true);
      expect(onlyPeer(observer).character).not.toHaveProperty('inventory');
      expect(observer.errors).toEqual([]);
    } finally { await browser.close(); }
  });

  it('preserves reciprocal movement repetition progress and snapshot-before-five ordering', async () => {
    const first = await publicOpen(production, { homeStop: 'technicalUniversity' }, 1_920_000);
    const second = await publicOpen(production, { homeStop: 'technicalUniversity' }, 1_920_000);
    await platform(production, first, 'technicalUniversity');
    await through(production, first, 'door', 'universityStreet');
    await through(production, first, 'door', 'clubStreet');
    await through(production, first, 'leftDoor', 'club');
    await readyClub(production, first);
    await platform(production, second, 'technicalUniversity');
    await through(production, second, 'door', 'universityStreet');
    await through(production, second, 'door', 'clubStreet');
    await approach(production, second, 'leftDoor');
    for (let span = 0; span < 10 && state(second).gameTimeMs < 2_041_000; span += 1) {
      await tick(production, [first, second], Math.max(1000, Math.min(60_000, Math.ceil((2_041_000 - state(second).gameTimeMs) * 3))));
    }
    expect(state(second).gameTimeMs).toBeGreaterThanOrEqual(2_041_000);
    expect(Math.floor(state(second).gameTimeMs / 1_440_000)).toBe(1);
    await through(production, second, 'leftDoor', 'club', 1400);
    expect(state(second).core.club?.phase).toBe(2);
    await reciprocal(first, second);
    expect(await intent(second, { club: { action: 1 } }, 1)).toMatchObject({ status: 1 });
    await tick(production, [first, second], 350);
    await expect.poll(() => onlyPeer(first).character, { timeout: 2_000, interval: 1 }).toMatchObject({ pose: 3, pushUpMs: 350 });
    await expect.poll(() => onlyPeer(second).character.x, { timeout: 2_000, interval: 1 }).toBeCloseTo(state(first).actor.worldX / state(first).place.width, 3);
    await production.advance(250);
    for (let repetitions = 2; repetitions <= 100; repetitions += 1) {
      expect(await intent(second, { club: { action: 1 } }, 1)).toMatchObject({ status: 1 });
      expect(state(second).core.club?.pushUps).toBe(repetitions);
      await production.advance(600);
    }
    await expect.poll(() => (state(second).core.club?.phase ?? 0) >= 3, { timeout: 2_000, interval: 1 }).toBe(true);
    await readyClub(production, second);
    await walk(production, second, { x: state(first).actor.worldX, reach: 75 });
    await expect.poll(() => onlyPeer(first).character, { timeout: 2_000, interval: 1 }).toMatchObject({ pose: 1 });
    expect(onlyPeer(first).character).not.toHaveProperty('pushUpMs');
    const giver = onlyPeer(first).id;
    const taker = onlyPeer(second).id;
    expect(await intent(second, { giveFive: { to: taker } }, 1)).toMatchObject({ status: 1 });
    await expect.poll(() => authorityFrames(first).some((value) => value.five?.from === giver), { timeout: 2_000, interval: 1 }).toBe(true);
    const delivered = authorityFrames(first);
    const fiveIndex = delivered.findIndex((value) => value.five?.from === giver);
    const event = delivered[fiveIndex]?.five; assert(event !== undefined);
    const preceding = delivered.slice(0, fiveIndex).filter((value) => value.players !== undefined).at(-1)?.players;
    expect(preceding).toMatchObject({ generation: state(first).generation, entry: state(first).entry ?? 0,
      players: [{ id: giver }] });
    expect(preceding?.players?.[0]?.character.x).toBeCloseTo(state(second).actor.worldX / state(second).place.width, 3);
    expect([1, 2]).toContain(preceding?.players?.[0]?.character.pose);
    expect(preceding?.sequence).toBeGreaterThanOrEqual(event.publicSequence ?? Infinity);
    expect(event).toMatchObject({ generation: state(first).generation, entry: state(first).entry ?? 0 });
  });

  it('bounds public peers to seven reciprocal edges and separates different places', async () => {
    const enterCorridor = async (peer: Peer): Promise<void> => {
      await through(production, peer, 'toiletDoor', 'toilet');
      await useTarget(production, peer, 'wardrobe');
      await useTarget(production, peer, 'kimono');
      await through(production, peer, 'leftDoor', 'bedroom');
      await through(production, peer, 'door', 'hall');
      await through(production, peer, 'door', 'kitchen');
      await through(production, peer, 'door', 'corridor');
    };
    const peers: Peer[] = [];
    for (let index = 0; index < 9; index += 1) {
      const peer = await publicOpen(production, { age: 10 + index });
      await enterCorridor(peer);
      peers.push(peer);
    }
    await expect.poll(() => {
      const snapshots = peers.map((peer) => snapshot(peer)?.players ?? []);
      const ids = peers.map((_, index) => snapshots.flat().find(({ character }) => character.age === 10 + index)?.id);
      return {
        counts: snapshots.map((players) => players.length).sort((a, b) => a - b),
        currentIdentities: ids.every((id) => id !== undefined && Number.isSafeInteger(id) && id > 0) && new Set(ids).size === peers.length,
        reciprocal: snapshots.every((players, index) => new Set(players.map(({ id }) => id)).size === players.length && players.every((other) => {
          const otherIndex = ids.indexOf(other.id);
          return otherIndex >= 0 && otherIndex !== index && other.character.age === 10 + otherIndex &&
            snapshots[otherIndex]?.some((remote) => remote.id === ids[index] && remote.character.age === 10 + index);
        })),
      };
    }, { timeout: 2_000, interval: 10 }).toEqual({ counts: [6, 7, 7, 7, 7, 7, 7, 7, 7], currentIdentities: true, reciprocal: true });
    const departing = peers[0];
    assert(departing !== undefined);
    await through(production, departing, 'leftDoor', 'kitchen');
    await expect.poll(() => snapshot(departing)?.players ?? [], { timeout: 2_000, interval: 10 }).toEqual([]);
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

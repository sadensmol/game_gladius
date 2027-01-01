import { afterAll, afterEach, assert, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { GameClock } from '../game-clock';
import { serverMeeting } from './meeting';
import { CHARACTER, clientFrame, Fixture, type Peer, PublicFixture, EPOCH, FakeMeeting, meetIn } from '../test-support/meet-server';
import { badOwnerBoolean, encode, SEED, frames as authorityFrames, intent, open, owner, send, call, client, ready, SNAPSHOT, view, approach, commonArea, onlyPeer, platform, publicOpen, readyClub, reciprocal, snapshot, state, through, tick, useTarget, walk, attachBrowser, frames, APPLE, PLATE, resume, rawIntent, board, sit, PROFILE, domainFrames, domainIntent, domainOpen, domainOwner, hasRawText, hydrationOf, schoolOf, sendDomain } from '../test-support/authority-harness';
import { randomBytes } from 'node:crypto';
import { create, fromBinary, toBinary, type MessageInitShape } from '@bufbuild/protobuf';
import { type BootstrapSeed } from './gameplay';
import { ClientFrameSchema, Facing, ProfileSchema, RosterRequestSchema, ServerFrameSchema } from './gen/gladius/meet/v2/meet_pb';
import { TRAIN_DOORS_OPEN } from '../assets';
import { personGait, runningGait } from '../person-motion';
import { TEXTS } from '../texts';
import { FakeGame, goThroughTrainDoors } from '../test-support/fake-game';
import { englishDevice } from '../test-support/school-harness';
import { combatFrames, combatOwner, combatPair, combatPlayers, combatSubmit } from '../test-support/authority-harness';

vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class { constructor(_config?: unknown) {} },
}));

const sharedMeetFixture = new Fixture('meet');
const sharedAppFixture = new PublicFixture();
beforeAll(async () => {
  await Promise.all([sharedMeetFixture.start(), sharedAppFixture.start()]);
}, 120_000);
afterAll(async () => {
  await Promise.all([sharedMeetFixture.stop(), sharedAppFixture.stop()]);
});

describe('server-transport', () => {
const fixture = sharedMeetFixture;
const production = sharedAppFixture;

beforeEach(async () => { await fixture.reset(); await production.reset(); });
afterEach(async () => {
  vi.unstubAllGlobals();
  await fixture.clear();
  await production.clear();
});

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
    // fails when settings hide a public player; the original test identity stays for its clock and lifecycle protections.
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
      const publicBefore = onlyPeer(first);
      const position = state(browser.observation).actor.worldX;
      const inventory = state(browser.observation).inventory;
      const pauseRequest = await browser.intent({ kind: 'pause' });
      expect(await browser.intent({ kind: 'pause' }), 'repeated Pause keeps the same public membership').toBe(pauseRequest + 1);
      await expect.poll(() => snapshot(first)?.players, { timeout: 2_000, interval: 1 })
        .toEqual([{ id: publicBefore.id, character: { ...publicBefore.character, busy: true } }]);
      expect(state(browser.observation).paused).toBe(true);
      await expect.poll(() => browser.session.others(), { timeout: 2_000, interval: 1 })
        .toMatchObject([{ id: onlyPeer(browser.observation).id }]);
      expect(Object.keys(onlyPeer(first).character).sort()).toEqual(['age', 'belt', 'busy', 'gender', 'kimono', 'pose', 'x']);
      expect(browser.session.sendIntent({ kind: 'move', direction: 1 })).toBeUndefined();
      expect(browser.session.sendIntent({ kind: 'use-selected', action: 'eat' })).toBeUndefined();
      expect(await intent(first, { giveFive: { to: publicBefore.id } }, 1)).toMatchObject({ status: 2, refusal: 4 });
      expect(await intent(first, { pause: {} }, 1)).toMatchObject({ status: 1 });
      const observerPosition = state(first).actor.worldX;
      const observerInventory = state(first).inventory;
      for (const body of [{ move: { direction: 1 } }, { useSelected: { action: 1 } }, { giveFive: { to: publicBefore.id } }]) {
        expect(await intent(first, body, 1)).toMatchObject({ status: 2, refusal: 4 });
      }
      await production.advance(3000);
      await expect.poll(() => [first, browser.observation].map((peer) => {
        const session = authorityFrames(peer).filter((value) => value.session !== undefined).at(-1)?.session;
        return { mode: session?.mode, time: session?.gameTimeMs };
      }), { timeout: 2_000, interval: 1 }).toEqual([{ mode: 2, time: before + 1000 }, { mode: 2, time: before + 1000 }]);
      expect(browser.clock.shared()).toBe(true);
      expect(browser.socket().readyState).toBe(WebSocket.OPEN);
      expect(state(browser.observation).actor.worldX).toBe(position);
      expect(state(browser.observation).inventory).toEqual(inventory);
      expect(state(first).actor.worldX).toBe(observerPosition);
      expect(state(first).inventory).toEqual(observerInventory);
      expect(await intent(first, { resume: {} }, 1)).toMatchObject({ status: 1 });
      await browser.intent({ kind: 'resume' });
      await expect.poll(() => snapshot(first)?.players, { timeout: 2_000, interval: 1 })
        .toEqual([{ id: publicBefore.id, character: publicBefore.character }]);
      await browser.intent({ kind: 'move', direction: 1 });
      await production.advance(100);
      await browser.intent({ kind: 'move', direction: 0 });
      expect(state(browser.observation).actor.worldX).toBeGreaterThan(position);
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
    const runNearStreetDoor = async (peer: Peer, id: string): Promise<void> => {
      const { place, profile } = state(peer);
      const target = place.targets?.find((candidate) => candidate.id === id);
      assert(target !== undefined);
      const goal = Math.max(place.minX ?? 0, Math.min(place.maxX ?? 0, target.centerX ?? 0));
      const speed = runningGait(personGait('girl', profile.age)).walkSpeed;
      for (let step = 0; step < 8; step += 1) {
        const distance = goal - state(peer).actor.worldX;
        if (Math.abs(distance) <= 200) return;
        expect(await combatSubmit(peer, { body: { case: 'move', value: { direction: distance > 0 ? 1 : -1, running: true } } }))
          .toMatchObject({ status: 1 });
        await production.advance(Math.min(200, Math.floor(Math.abs(distance) * 1000 / speed)));
        expect(await intent(peer, { move: { direction: 0 } }, 1)).toMatchObject({ status: 1 });
        expect(Math.abs(state(peer).actor.worldX - goal)).toBeLessThan(Math.abs(distance));
      }
    };
    const first = await publicOpen(production, { homeStop: 'technicalUniversity' }, 1_920_000);
    const second = await publicOpen(production, { homeStop: 'technicalUniversity' }, 1_920_000);
    await platform(production, first, 'technicalUniversity', { runLongApproaches: true });
    await through(production, first, 'door', 'universityStreet');
    await runNearStreetDoor(first, 'door');
    await through(production, first, 'door', 'clubStreet');
    await runNearStreetDoor(first, 'leftDoor');
    await through(production, first, 'leftDoor', 'club');
    await readyClub(production, first);
    await platform(production, second, 'technicalUniversity', { runLongApproaches: true });
    await through(production, second, 'door', 'universityStreet');
    await runNearStreetDoor(second, 'door');
    await through(production, second, 'door', 'clubStreet');
    await runNearStreetDoor(second, 'leftDoor');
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
    // Run the long private legs so nine legal arrivals do not exhaust the graph test's deadline.
    const runNear = async (peer: Peer, id: string): Promise<void> => {
      const { place, profile } = state(peer);
      const target = place.targets?.find((value) => value.id === id);
      assert(target !== undefined);
      const goal = Math.max(place.minX ?? 0, Math.min(place.maxX ?? 0, target.centerX ?? 0));
      const speed = runningGait(personGait('girl', profile.age)).walkSpeed;
      for (let step = 0; step < 4; step += 1) {
        const x = state(peer).actor.worldX;
        const distance = goal - x;
        if (Math.abs(distance) <= 200) return;
        expect(await combatSubmit(peer, { body: { case: 'move', value: { direction: distance > 0 ? 1 : -1, running: true } } }))
          .toMatchObject({ status: 1 });
        await production.advance(Math.min(200, Math.floor(Math.abs(distance) * 1000 / speed)));
        expect(await intent(peer, { move: { direction: 0 } }, 1)).toMatchObject({ status: 1 });
        expect(Math.abs(state(peer).actor.worldX - goal)).toBeLessThan(Math.abs(distance));
      }
    };
    const enterCorridor = async (peer: Peer): Promise<void> => {
      await through(production, peer, 'toiletDoor', 'toilet');
      await runNear(peer, 'wardrobe');
      await useTarget(production, peer, 'wardrobe');
      await useTarget(production, peer, 'kimono');
      await runNear(peer, 'leftDoor');
      await through(production, peer, 'leftDoor', 'bedroom');
      await runNear(peer, 'door');
      await through(production, peer, 'door', 'hall');
      await runNear(peer, 'door');
      await through(production, peer, 'door', 'kitchen');
      await runNear(peer, 'door');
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
});

describe('checkpoint-promotion', () => {
const fixture = sharedMeetFixture;

beforeEach(async () => { await fixture.reset(); });
afterEach(async () => { await fixture.clear(); });

const latestSession = (peer: Peer) => frames(peer).filter((frame) => frame.session !== undefined).at(-1)?.session;

describe('acknowledged solo checkpoint', () => {
  it('promotes the advanced incumbent calendar after a same-socket processing barrier', async () => {
    const incumbent = await open(fixture, { ...SEED, soloTimeMs: 1_920_000 });
    await expect.poll(() => latestSession(incumbent)).toMatchObject({ mode: 1, gameTimeMs: 1_920_000 });
    const epoch = latestSession(incumbent)?.epoch;
    await fixture.advance(3_000);
    expect(await intent(incumbent, { selectSlot: { slot: 1 } })).toMatchObject({ status: 1 });
    await expect.poll(() => latestSession(incumbent)).toMatchObject({ mode: 1, gameTimeMs: 1_921_000 });
    const newcomer = await open(fixture, { ...SEED, soloTimeMs: 9_000_000 });
    await expect.poll(() => [latestSession(incumbent), latestSession(newcomer)], { timeout: 2_000 }).toEqual([
      expect.objectContaining({ epoch, mode: 2, gameTimeMs: 1_921_000 }),
      expect.objectContaining({ epoch, mode: 2, gameTimeMs: 1_921_000 }),
    ]);
  });
});
});

describe('authority', () => {
const fixture = sharedMeetFixture;

beforeEach(async () => { await fixture.reset(); });
afterEach(async () => { await fixture.clear(); });

describe('server-owned private gameplay', () => {
  it('integrates canonical movement from server time rather than a final client position', async () => {
    const peer = await open(fixture);
    const before = owner(peer); assert(before !== undefined);
    expect(await intent(peer, { move: { direction: 1 } })).toMatchObject({ status: 1 });
    await fixture.advance(100);
    expect(await intent(peer, { move: { direction: 0 } })).toMatchObject({ status: 1 });
    const after = owner(peer); assert(after !== undefined);
    expect(after.actor.worldX - before.actor.worldX).toBeCloseTo(27.6, 1);
    expect(after.actor.worldX).toBeLessThanOrEqual(after.place.maxX);
    expect(after.place.instance).toBe(before.place.instance);
  });

  it('refuses a train seat in a private bedroom without changing the actor', async () => {
    const peer = await open(fixture);
    const before = owner(peer)?.actor;
    expect(await intent(peer, { sit: { seat: 1 } })).toMatchObject({ status: 2, refusal: 2 });
    expect(owner(peer)?.actor).toEqual(before);
    const last = owner(peer); assert(last !== undefined);
    send(peer, { here: { place: 'firstTrain', entry: 9, character: { x: 1, pose: 4, seat: 1, gender: 1, age: 30, kimono: 'black' } } });
    await expect.poll(() => peer.closeCode, { timeout: 2_000 }).toBe(1008);
  });

  it('consumes one owner portion while keeping the other owner and neighboring slot private and intact', async () => {
    const first = await open(fixture);
    const second = await open(fixture, { ...SEED, inventory: { slots: [PLATE], selected: 1 } });
    const otherInventory = owner(second)?.inventory;
    expect(await intent(first, { useSelected: { action: 1 } })).toMatchObject({ status: 1 });
    await fixture.advance(1500);
    await expect.poll(() => owner(first)?.inventory.slots?.some((slot) => slot.item === 'apple'), { timeout: 2_000 }).toBe(false);
    expect(owner(first)?.inventory.slots).toEqual([PLATE]);
    expect(owner(second)?.inventory).toEqual(otherInventory);
    expect(frames(second).flatMap((value) => value.players?.players ?? [])).toEqual([]);
    expect(first.bytes.every((bytes) => bytes.length <= 4096)).toBe(true);
    expect(second.bytes.every((bytes) => bytes.length <= 4096)).toBe(true);
    expect(owner(first)?.place.instance).not.toBe(owner(second)?.place.instance);
  });

  it('refuses a busy selection and preserves the exact unfinished entry and its progress', async () => {
    const peer = await open(fixture, { ...SEED, inventory: { ...SEED.inventory, using: { slot: 0, elapsedMs: 400 } } });
    const before = owner(peer)?.inventory;
    expect(await intent(peer, { selectSlot: { slot: 1 } })).toMatchObject({ status: 2, refusal: 4 });
    expect(owner(peer)?.inventory).toEqual(before);
    expect(owner(peer)?.inventory).toMatchObject({ slots: [APPLE, PLATE], selected: 0, using: { elapsedMs: 400 } });
  });

  it('refuses a semantically invalid private seed rather than sanitizing it into an owned game', async () => {
    const peer = await fixture.connect();
    send(peer, { openGame: { create: { ...SEED, inventory: { slots: [APPLE, { ...APPLE, index: 1 }], selected: 0 }, startNonce: randomBytes(32) } } });
    await expect.poll(() => peer.closeCode !== undefined || frames(peer).some((value) => value.openResult !== undefined)).toBe(true);
    expect(frames(peer).find((value) => value.openResult !== undefined)?.openResult).toMatchObject({ status: 5 });
    expect(owner(peer)).toBeUndefined();
  });

  it('replays the same finalized request once without applying a second mutation', async () => {
    const peer = await open(fixture);
    const result = await intent(peer, { selectSlot: { slot: 1 } });
    expect(result).toMatchObject({ status: 1 });
    const before = owner(peer); assert(before !== undefined);
    const count = frames(peer).filter((value) => value.intentResult !== undefined).length;
    send(peer, { intent: { generation: before.generation, request: result.request, entry: before.entry ?? 0, selectSlot: { slot: 1 } } });
    await expect.poll(() => frames(peer).filter((value) => value.intentResult !== undefined).length).toBe(count + 1);
    expect(frames(peer).filter((value) => value.intentResult !== undefined).at(-1)?.intentResult).toEqual(result);
    expect(owner(peer)?.inventory).toEqual(before.inventory);
    expect(owner(peer)?.appliedRequest).toBe(result.request);
  });

  it('resynchronizes a request gap and policy-closes a changed duplicate without applying it', async () => {
    const peer = await open(fixture);
    const accepted = await intent(peer, { selectSlot: { slot: 1 } });
    const before = owner(peer); assert(before !== undefined);
    send(peer, { intent: { generation: before.generation, request: accepted.request + 2, entry: before.entry ?? 0, selectSlot: { slot: 0 } } });
    await expect.poll(() => frames(peer).some((value) => value.intentResult?.request === accepted.request + 2 && value.intentResult.status === 3)).toBe(true);
    expect(owner(peer)?.inventory).toEqual(before.inventory);
    expect(owner(peer)?.appliedRequest).toBe(accepted.request);
    send(peer, { intent: { generation: before.generation, request: accepted.request, entry: before.entry ?? 0, selectSlot: { slot: 0 } } });
    await expect.poll(() => peer.closeCode, { timeout: 2_000 }).toBe(1008);
  });

  it('pauses owner use without pausing shared time and resumes the same portion', async () => {
    const peer = await open(fixture, { ...SEED, inventory: { ...SEED.inventory, using: { slot: 0, elapsedMs: 400 } } });
    const other = await open(fixture);
    expect(await intent(peer, { pause: {} })).toMatchObject({ status: 1 });
    const inventory = owner(peer)?.inventory;
    const time = owner(other)?.gameTimeMs; assert(time !== undefined);
    await fixture.advance(3000);
    expect(await intent(other, { selectSlot: { slot: 1 } })).toMatchObject({ status: 1 });
    expect(owner(other)?.gameTimeMs).toBe(time + 1000);
    expect(owner(peer)?.inventory).toEqual(inventory);
    const restored = await resume(fixture, peer);
    expect(owner(restored)?.inventory).toEqual(inventory);
    expect(await intent(restored, { resume: {} })).toMatchObject({ status: 1, request: 1 });
    await fixture.advance(1100);
    await expect.poll(() => owner(restored)?.inventory.slots).toEqual([PLATE]);
  });

  it('refuses an expired resume without accepting a replacement inventory seed', async () => {
    const peer = await open(fixture);
    const state = owner(peer); assert(state !== undefined);
    const credential = state.resumeCredential;
    assert(credential !== undefined && credential.length === 32, 'successful attach issues an owner-only capability');
    peer.socket.close();
    await expect.poll(() => peer.closeCode).toBeDefined();
    for (let index = 0; index < 5; index += 1) await fixture.advance(60_000);
    await fixture.advance(1);
    const next = await fixture.connect();
    send(next, { openGame: { resume: { credential, confirmedSequence: state.sequence } } });
    await expect.poll(() => next.closeCode !== undefined || frames(next).some((value) => value.openResult !== undefined)).toBe(true);
    expect(frames(next).find((value) => value.openResult !== undefined)?.openResult).toMatchObject({ status: 3 });
    expect(owner(next)).toBeUndefined();
  });
});
});

describe('poses', () => {
const fixture = sharedMeetFixture;
const production = sharedAppFixture;

beforeEach(async () => { await fixture.reset(); await production.reset(); });
afterEach(async () => { await fixture.clear(); await production.clear(); });

describe('accepted train poses', () => {
  it('relays a seated rider and restores standing through the real Go handler', async () => {
    const rider = await publicOpen(production);
    const observer = await publicOpen(production);
    await platform(production, rider, 'varketili');
    await platform(production, observer, 'varketili');
    await board(production, [rider, observer], 'firstTrain');
    await reciprocal(rider, observer);
    const standingX = await sit(production, rider, 1);
    await expect.poll(() => onlyPeer(observer).character, { timeout: 2_000, interval: 1 }).toMatchObject({ pose: 4, seat: 1 });
    expect(await intent(rider, { stand: {} }, 1)).toMatchObject({ status: 1 });
    expect(state(rider).actor.worldX).toBeCloseTo(standingX);
    await expect.poll(() => onlyPeer(observer).character, { timeout: 2_000, interval: 1 }).toMatchObject({ pose: 1 });
    expect(onlyPeer(observer).character).not.toHaveProperty('seat');
    expect(await intent(rider, { move: { direction: 1 } }, 1)).toMatchObject({ status: 1 });
    await production.advance(100);
    expect(await intent(rider, { move: { direction: 0 } }, 1)).toMatchObject({ status: 1 });
    await expect.poll(() => onlyPeer(observer).character.x, { timeout: 2_000, interval: 1 }).toBeCloseTo(state(rider).actor.worldX / state(rider).place.width, 3);
  });

  it('retains the fourth seat for a later observer even when the rider omits busy', async () => {
    const rider = await publicOpen(production, { age: 50, gender: 2, homeStop: 'technicalUniversity' });
    const prepared = await publicOpen(production, { homeStop: 'tsereteli' });
    await platform(production, prepared, 'tsereteli', { runLongApproaches: true });
    expect(await intent(prepared, { pause: {} }, 1)).toMatchObject({ status: 1 });
    await platform(production, rider, 'technicalUniversity', { runLongApproaches: true });
    await board(production, [rider], 'secondTrainBack');
    const run = state(rider).place.instance;
    await sit(production, rider, 4);
    expect(frames(prepared).some((value) => value.players?.world?.room === 'secondTrainBack')).toBe(false);
    const observer = await resume(production, prepared);
    expect(await intent(observer, { resume: {} }, 1)).toMatchObject({ status: 1 });
    expect(state(observer).place.room).toBe('tsereteli');
    await board(production, [observer], 'secondTrainBack', run);
    await reciprocal(rider, observer);
    await expect.poll(() => onlyPeer(observer).character, { timeout: 2_000, interval: 1 }).toMatchObject({ age: 50, gender: 2, pose: 4, seat: 4 });
    expect(await intent(rider, { giveFive: { to: onlyPeer(rider).id } }, 1)).toMatchObject({ status: 2 });
    expect(await intent(observer, { giveFive: { to: onlyPeer(observer).id } }, 1)).toMatchObject({ status: 2 });
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(frames(rider).some((value) => value.five !== undefined)).toBe(false);
    expect(frames(observer).some((value) => value.five !== undefined)).toBe(false);
  });

  it.each([
    { name: 'a standing seat', tag: 14, bytes: [8, 1] },
    { name: 'duplicate seat tags', tag: 13, bytes: [8, 1, 8, 1] },
    { name: 'a wrong-wire-type seat', tag: 13, bytes: [10, 1, 1] },
  ])('policy-closes $name instead of silently stripping it', async ({ tag, bytes }) => {
    const rider = await open(fixture);
    const state = owner(rider); assert(state !== undefined);
    rider.socket.send(rawIntent({ generation: state.generation, request: 1, entry: state.entry }, tag, bytes));
    await expect.poll(() => rider.closeCode, { timeout: 2_000, interval: 10 }).toBe(1008);
  });
});
});

describe('world-domains', () => {
const production = sharedAppFixture;

beforeEach(async () => { await production.reset(); });
afterEach(async () => { await production.clear(); });

const SCHOOL_OPEN_TIME_MS = 860_000;
const KITCHEN_APPLE = { index: 1, item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const FULL_SEED_SLOTS = [
  { index: 0, item: 'apple', sourceId: 'kitchen.fridge.apple' },
  { index: 1, item: 'plate', sourceId: 'kitchen.wallCabinet.plate' },
  { index: 2, item: 'mug', sourceId: 'kitchen.baseCabinet.mug' },
  { index: 3, item: 'soap', sourceId: 'toilet.washCabinet.soap' },
] as const;

describe('shared world and domain server authority', () => {
  it('awards a contested train seat to the first claimant and projects consistent occupancy before and after release', async () => {
    const first = await publicOpen(production);
    const second = await publicOpen(production);
    await platform(production, first, 'varketili');
    await platform(production, second, 'varketili');
    await board(production, [first, second], 'firstTrain');
    await reciprocal(first, second);

    const seat = state(first).place.seats?.find((entry) => entry.seat === 1);
    assert(seat?.anchor !== undefined, 'seat1 must expose its canonical anchor in the shared train instance');
    await walk(production, second, { x: seat.anchor.worldX, reach: 75 });
    await sit(production, first, 1);

    await expect.poll(() => onlyPeer(second).character, { timeout: 2_000, interval: 1 }).toMatchObject({ pose: 4, seat: 1 });
    await expect.poll(() => snapshot(second)?.world?.seats?.find((entry) => entry.seat === 1), { timeout: 2_000, interval: 1 })
      .toMatchObject({ seat: 1, occupant: 1, publicPlayerId: onlyPeer(second).id });
    expect(state(first).place.seats?.find((entry) => entry.seat === 1)).toMatchObject({ seat: 1, occupant: 1 });

    expect(await intent(first, { stand: {} }, 1)).toMatchObject({ status: 1 });
    await expect.poll(() => onlyPeer(second).character, { timeout: 2_000, interval: 1 }).toMatchObject({ pose: 1 });
    expect(onlyPeer(second).character).not.toHaveProperty('seat');

    expect(await intent(second, { sit: { seat: 1 } }, 1)).toMatchObject({ status: 1 });
    expect(state(second).actor).toMatchObject({ pose: 4, seat: 1 });
    await expect.poll(() => onlyPeer(first).character, { timeout: 2_000, interval: 1 }).toMatchObject({ pose: 4, seat: 1 });
    await expect.poll(() => snapshot(first)?.world?.seats?.find((entry) => entry.seat === 1), { timeout: 2_000, interval: 1 })
      .toMatchObject({ seat: 1, occupant: 1, publicPlayerId: onlyPeer(first).id });
  });

  it('refuses a competing claim on an occupied train seat without displacing its owner or diverging projections', async () => {
    const first = await publicOpen(production);
    const second = await publicOpen(production);
    await platform(production, first, 'varketili', { runLongApproaches: true });
    await platform(production, second, 'varketili', { runLongApproaches: true });
    await board(production, [first, second], 'firstTrain');
    await reciprocal(first, second);

    const seat = state(first).place.seats?.find((entry) => entry.seat === 1);
    assert(seat?.anchor !== undefined, 'seat1 must expose its canonical anchor in the shared train instance');
    await walk(production, second, { x: seat.anchor.worldX, reach: 75 });
    await sit(production, first, 1);
    await expect.poll(() => onlyPeer(second).character, { timeout: 2_000, interval: 1 }).toMatchObject({ pose: 4, seat: 1 });

    const secondBefore = state(second).actor;
    expect(await intent(second, { sit: { seat: 1 } }, 1)).toMatchObject({ status: 2, refusal: 7 });
    expect(state(second).actor).toMatchObject({ pose: 1, worldX: secondBefore.worldX });
    expect(state(second).actor).not.toHaveProperty('seat');
    expect(state(first).actor).toMatchObject({ pose: 4, seat: 1 });
    expect(onlyPeer(second).character).toMatchObject({ pose: 4, seat: 1 });
    expect(onlyPeer(first).character).toMatchObject({ pose: 1 });
    expect(onlyPeer(first).character).not.toHaveProperty('seat');
    expect(snapshot(second)?.world?.seats?.find((entry) => entry.seat === 1)).toMatchObject({ seat: 1, occupant: 1, publicPlayerId: onlyPeer(second).id });
  });

  it('updates owner-private water bottle sips and kitchen refill on the server while isolating other players', async () => {
    const first = await domainOpen(production);
    const second = await domainOpen(production);
    await through(production, first, 'door', 'hall');
    await through(production, first, 'door', 'kitchen');
    await useTarget(production, first, 'fridge');
    await useTarget(production, first, 'waterBottle');

    expect(domainOwner(first)?.inventory).toMatchObject({
      slots: [{ index: 0, item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', waterBottle: { remainingSips: 12 } }],
      selected: 0,
    });
    expect(hydrationOf(first)).toMatchObject({ phase: 1 });

    expect(await domainIntent(first, { hydrationDrink: {} })).toMatchObject({ status: 1 });
    expect(domainOwner(first)?.inventory).toMatchObject({
      slots: [{ index: 0, item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', waterBottle: { remainingSips: 11 } }],
      selected: 0,
    });

    await approach(production, first, 'sink');
    expect(await domainIntent(first, { hydrationRefill: {} })).toMatchObject({ status: 1 });
    expect(domainOwner(first)?.inventory).toMatchObject({
      slots: [{ index: 0, item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', waterBottle: { remainingSips: 12 } }],
      selected: 0,
    });

    expect(domainOwner(second)?.inventory.slots ?? []).toEqual([]);
    expect(domainFrames(second).flatMap((frame) => frame.players?.players ?? [])).toEqual([]);
    expect(hasRawText(second, 'kitchen.fridge.waterBottle')).toBe(false);
  });

  it('refuses empty sips wrong-room refills and over-capacity water seeds without mutating inventory', async () => {
    const emptySeed = {
      slots: [{ index: 0, item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', waterBottle: { remainingSips: 0 } }],
      selected: 0,
    };
    const peer = await domainOpen(production, { inventory: emptySeed });
    const before = domainOwner(peer)?.inventory;

    const drinkRefusal = await domainIntent(peer, { hydrationDrink: {} });
    expect(drinkRefusal.status).toBe(2);
    expect(drinkRefusal.refusal).toBeGreaterThan(0);
    expect(domainOwner(peer)?.inventory).toEqual(before);

    const refillRefusal = await domainIntent(peer, { hydrationRefill: {} });
    expect(refillRefusal.status).toBe(2);
    expect([2, 3, 8]).toContain(refillRefusal.refusal);
    expect(domainOwner(peer)?.inventory).toEqual(before);

    const invalid = await production.connect();
    sendDomain(invalid, {
      openGame: {
        create: {
          soloTimeMs: 480_000,
          profile: { ...PROFILE, age: 8 },
          inventory: {
            slots: [{ index: 0, item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', waterBottle: { remainingSips: 13 } }],
            selected: 0,
          },
          startNonce: randomBytes(32),
        },
      },
    });
    await expect.poll(() => invalid.closeCode !== undefined || domainFrames(invalid).some((frame) => frame.openResult !== undefined), { timeout: 2_000, interval: 10 }).toBe(true);
    expect(domainFrames(invalid).find((frame) => frame.openResult !== undefined)?.openResult).toMatchObject({ status: 5 });
    expect(domainOwner(invalid)).toBeUndefined();
  });

  it('advances authoritative school arrival and lesson state on the shared clock without altering peer time', async () => {
    const student = await domainOpen(production, { profile: { homeStop: 'avlabari' }, soloTimeMs: SCHOOL_OPEN_TIME_MS });
    const observer = await domainOpen(production, { profile: { homeStop: 'varketili' } });

    await through(production, student, 'toiletDoor', 'toilet');
    await useTarget(production, student, 'wardrobe');
    await useTarget(production, student, 'schoolUniform');
    await through(production, student, 'leftDoor', 'bedroom');
    for (const room of ['hall', 'kitchen', 'corridor']) await through(production, student, 'door', room);
    await approach(production, student, 'door');
    const floor = state(student).profile.floor;
    if (!state(student).place.lift?.doorsOpen || state(student).place.lift?.currentFloor !== floor) {
      expect(await intent(student, { useTarget: { targetId: 'door' } }, 1)).toMatchObject({ status: 1 });
      for (let elapsed = 0; elapsed < 6_000 && (!state(student).place.lift?.doorsOpen || state(student).place.lift?.currentFloor !== floor); elapsed += 250) {
        await tick(production, [student, observer], 250);
      }
    }
    expect(state(student).place.lift).toMatchObject({ doorsOpen: true, currentFloor: floor });
    await through(production, student, 'door', 'lift');
    await tick(production, [student, observer], floor * 1_000 + 500);
    await expect.poll(() => state(student).place.room, { timeout: 2_000, interval: 1 }).toBe('ground');
    await through(production, student, 'leftDoor', 'street');
    await through(production, student, 'school', 'school98');

    expect(domainOwner(student)?.place).toMatchObject({ room: 'school98', instance: 'avlabari.school98.hall' });
    const hallSchool = schoolOf(student);
    assert(hallSchool !== undefined, 'school domain state must be present after entering School No. 98');
    expect(hallSchool.area).toBe(2);
    expect([2, 3]).toContain(hallSchool.arrival);
    expect(hallSchool.returnRoute).toBe(2);
    expect(hallSchool.revision).toBeGreaterThan(0);

    await approach(production, student, 'classroomA');
    expect(await domainIntent(student, { schoolUseTarget: { expectedRevision: hallSchool.revision, targetId: 'classroomA' } })).toMatchObject({ status: 1 });
    await tick(production, [student, observer], 500);
    await expect.poll(() => domainOwner(student)?.place, { timeout: 2_000, interval: 1 })
      .toMatchObject({ room: 'school98A', instance: 'avlabari.school98.classroomA' });

    const classSchool = schoolOf(student);
    assert(classSchool !== undefined);
    expect(classSchool.area).toBe(3);

    await approach(production, student, 'teacher');
    expect(await domainIntent(student, { schoolUseTarget: { expectedRevision: classSchool.revision, targetId: 'teacher' } })).toMatchObject({ status: 1 });
    const questionSchool = schoolOf(student);
    assert(questionSchool !== undefined);
    expect(questionSchool.phase).toBe(2);
    expect(questionSchool.revision).toBeGreaterThan(classSchool.revision);

    const observerTimeBefore = state(observer).gameTimeMs;
    expect(await domainIntent(student, { schoolAnswer: { expectedRevision: questionSchool.revision, answerIndex: 0 } })).toMatchObject({ status: 1 });
    const feedbackSchool = schoolOf(student);
    assert(feedbackSchool !== undefined);
    expect(feedbackSchool.phase).toBe(3);
    expect(feedbackSchool.revision).toBeGreaterThan(questionSchool.revision);

    expect(state(observer).gameTimeMs).toBe(observerTimeBefore);
    await tick(production, [student, observer], 3_000);
    expect(state(observer).gameTimeMs).toBeCloseTo(observerTimeBefore + 1_000, 1);
    expect(hasRawText(observer, 'avlabari.school98.classroomA')).toBe(false);

    expect(await domainIntent(student, { schoolClose: { expectedRevision: feedbackSchool.revision } })).toMatchObject({ status: 1 });
    expect(schoolOf(student)?.phase).toBe(1);
  });

  it('refuses out-of-place school intents generic interior bypasses and stale revisions without mutating state', async () => {
    const student = await domainOpen(production, { profile: { homeStop: 'avlabari' }, soloTimeMs: SCHOOL_OPEN_TIME_MS });
    const initialSchool = schoolOf(student);
    assert(initialSchool !== undefined, 'school domain state initializes on open');
    const outOfPlace = await domainIntent(student, { schoolUseTarget: { expectedRevision: initialSchool.revision, targetId: 'teacher' } });
    expect(outOfPlace.status).toBe(2);
    expect([2, 8]).toContain(outOfPlace.refusal);
    expect(domainOwner(student)?.place.room).toBe('bedroom');
    expect(schoolOf(student)?.phase).toBe(1);

    await through(production, student, 'toiletDoor', 'toilet');
    await useTarget(production, student, 'wardrobe');
    await useTarget(production, student, 'schoolUniform');
    await through(production, student, 'leftDoor', 'bedroom');
    for (const room of ['hall', 'kitchen', 'corridor']) await through(production, student, 'door', room);
    await approach(production, student, 'door');
    const floor = state(student).profile.floor;
    if (!state(student).place.lift?.doorsOpen || state(student).place.lift?.currentFloor !== floor) {
      expect(await intent(student, { useTarget: { targetId: 'door' } }, 1)).toMatchObject({ status: 1 });
      for (let elapsed = 0; elapsed < 6_000 && (!state(student).place.lift?.doorsOpen || state(student).place.lift?.currentFloor !== floor); elapsed += 250) {
        await tick(production, [student], 250);
      }
    }
    expect(state(student).place.lift).toMatchObject({ doorsOpen: true, currentFloor: floor });
    await through(production, student, 'door', 'lift');
    await tick(production, [student], floor * 1_000 + 500);
    await expect.poll(() => state(student).place.room, { timeout: 2_000, interval: 1 }).toBe('ground');
    await through(production, student, 'leftDoor', 'street');
    await through(production, student, 'school', 'school98');

    const hallSchool = schoolOf(student);
    assert(hallSchool !== undefined);
    await approach(production, student, 'classroomA');
    expect(await intent(student, { useTarget: { targetId: 'classroomA' } }, 1)).toMatchObject({ status: 2, refusal: 8 });
    expect(domainOwner(student)?.place.room).toBe('school98');

    expect(await domainIntent(student, { schoolUseTarget: { expectedRevision: hallSchool.revision, targetId: 'classroomA' } })).toMatchObject({ status: 1 });
    await tick(production, [student], 500);
    await expect.poll(() => domainOwner(student)?.place.room, { timeout: 2_000, interval: 1 }).toBe('school98A');

    const classSchool = schoolOf(student);
    assert(classSchool !== undefined);
    expect(classSchool.revision).toBeGreaterThan(hallSchool.revision);
    await approach(production, student, 'teacher');
    expect(await domainIntent(student, { schoolUseTarget: { expectedRevision: hallSchool.revision, targetId: 'teacher' } })).toMatchObject({ status: 2, refusal: 10 });
    expect(schoolOf(student)).toMatchObject({ phase: 1, revision: classSchool.revision });
  });

  it('commits Varketili shop purchases and ordinary returns atomically while preserving neighbor slots and privacy', async () => {
    const shopper = await domainOpen(production, { inventory: { slots: [KITCHEN_APPLE], selected: 1 } });
    const bystander = await domainOpen(production);

    await commonArea(production, shopper);
    await through(production, shopper, 'leftDoor', 'street');
    await through(production, shopper, 'shop', 'varketiliShop');
    expect(domainOwner(shopper)?.place).toMatchObject({ room: 'varketiliShop', instance: 'varketiliShop' });

    await commonArea(production, bystander);
    await through(production, bystander, 'leftDoor', 'street');
    await through(production, bystander, 'shop', 'varketiliShop');
    await reciprocal(shopper, bystander);

    await approach(production, shopper, 'shopCounter');
    expect(await domainIntent(shopper, { shopBuy: { sku: 1 } })).toMatchObject({ status: 1 });
    expect(domainOwner(shopper)?.inventory).toMatchObject({
      slots: [
        { index: 0, item: 'waterBottle', sourceId: 'varketiliShop.water', waterBottle: { remainingSips: 12 } },
        KITCHEN_APPLE,
      ],
      selected: 0,
    });

    expect(await domainIntent(shopper, { shopBuy: { sku: 4 } })).toMatchObject({ status: 1 });
    expect(domainOwner(shopper)?.inventory).toMatchObject({
      slots: [
        { index: 0, item: 'waterBottle', sourceId: 'varketiliShop.water', waterBottle: { remainingSips: 12 } },
        KITCHEN_APPLE,
        { index: 2, item: 'soap', sourceId: 'varketiliShop.soap' },
      ],
      selected: 2,
    });

    expect(await domainIntent(shopper, { shopReturn: { sourceId: 'varketiliShop.soap' } })).toMatchObject({ status: 1 });
    expect(domainOwner(shopper)?.inventory.slots).toEqual([
      { index: 0, item: 'waterBottle', sourceId: 'varketiliShop.water', waterBottle: { remainingSips: 12 } },
      KITCHEN_APPLE,
    ]);

    expect(domainOwner(bystander)?.inventory.slots ?? []).toEqual([]);
    expect(hasRawText(bystander, 'varketiliShop.water')).toBe(false);
    expect(hasRawText(bystander, 'varketiliShop.soap')).toBe(false);
  });

  it('refuses wrong-room buys shop-water returns and full-bag purchases without mutating inventory', async () => {
    const shopper = await domainOpen(production);
    expect(await domainIntent(shopper, { shopBuy: { sku: 4 } })).toMatchObject({ status: 2, refusal: 2 });
    expect(domainOwner(shopper)?.inventory.slots ?? []).toEqual([]);

    await commonArea(production, shopper);
    await through(production, shopper, 'leftDoor', 'street');
    await through(production, shopper, 'shop', 'varketiliShop');
    await approach(production, shopper, 'shopCounter');
    expect(await domainIntent(shopper, { shopBuy: { sku: 1 } })).toMatchObject({ status: 1 });
    const withWater = domainOwner(shopper)?.inventory;

    expect(await domainIntent(shopper, { shopReturn: { sourceId: 'varketiliShop.water' } })).toMatchObject({ status: 2, refusal: 8 });
    expect(domainOwner(shopper)?.inventory).toEqual(withWater);
    expect(await intent(shopper, { returnSource: { sourceId: 'varketiliShop.water' } }, 1)).toMatchObject({ status: 2, refusal: 8 });
    expect(domainOwner(shopper)?.inventory).toEqual(withWater);

    const fullBuyer = await domainOpen(production, { inventory: { slots: [...FULL_SEED_SLOTS], selected: 2 } });
    const fullBefore = domainOwner(fullBuyer)?.inventory;
    await commonArea(production, fullBuyer);
    await through(production, fullBuyer, 'leftDoor', 'street');
    await through(production, fullBuyer, 'shop', 'varketiliShop');
    await approach(production, fullBuyer, 'shopCounter');
    expect(await domainIntent(fullBuyer, { shopBuy: { sku: 3 } })).toMatchObject({ status: 2, refusal: 5 });
    expect(domainOwner(fullBuyer)?.inventory).toEqual(fullBefore);
  });
});
});

  it('authoritative clothing > replaces and removes both wardrobe outfits without consuming a full inventory', async () => {
    const { Outfit: WireOutfit } = await import('./gen/gladius/meet/v2/meet_pb');
    const production = sharedAppFixture;
    function clothingOwner(peer: Pick<Peer, 'bytes'>): import('./gen/gladius/meet/v2/meet_pb').OwnerSnapshot {
      const current = peer.bytes.map(bytes => fromBinary(ServerFrameSchema, bytes))
        .filter(frame => frame.payload.case === 'ownerSnapshot').at(-1);
      assert(current?.payload.case === 'ownerSnapshot');
      return current.payload.value;
    }
    await production.reset();
    try {
      const peer = await domainOpen(production, { inventory: { slots: [
        APPLE, PLATE, { index: 2, item: 'mug', sourceId: 'kitchen.baseCabinet.mug' },
        { index: 3, item: 'soap', sourceId: 'toilet.washCabinet.soap' },
      ], selected: 2 } });
      const inventory = clothingOwner(peer).inventory;
      await through(production, peer, 'toiletDoor', 'toilet');
      await useTarget(production, peer, 'wardrobe');
      expect(state(peer).place.targets?.filter(target => ['kimono', 'schoolUniform'].includes(target.id)).map(target => target.id).sort())
        .toEqual(['kimono', 'schoolUniform']);
      for (const [targetId, outfit, kimonoOn] of [
        ['schoolUniform', WireOutfit.SCHOOL_UNIFORM, false], ['kimono', undefined, true],
        ['kimono', undefined, false], ['schoolUniform', WireOutfit.SCHOOL_UNIFORM, false],
        ['schoolUniform', undefined, false],
      ] as const) {
        await tick(production, [peer], 1_000);
        await useTarget(production, peer, targetId);
        expect(clothingOwner(peer).actor?.outfit).toBe(outfit);
        expect(clothingOwner(peer).actor?.kimonoOn).toBe(kimonoOn);
        expect(clothingOwner(peer).inventory).toEqual(inventory);
        expect(clothingOwner(peer).sources.some(source => /kimono|schoolUniform/.test(source.sourceId))).toBe(false);
      }
    } finally { vi.unstubAllGlobals(); await production.clear(); }
  });

  it('authoritative clothing > replays a uniform toggle once and retains closed distant and paused wardrobe guards', async () => {
    const { Outfit: WireOutfit } = await import('./gen/gladius/meet/v2/meet_pb');
    const production = sharedAppFixture;
    function clothingOwner(peer: Pick<Peer, 'bytes'>): import('./gen/gladius/meet/v2/meet_pb').OwnerSnapshot {
      const current = peer.bytes.map(bytes => fromBinary(ServerFrameSchema, bytes))
        .filter(frame => frame.payload.case === 'ownerSnapshot').at(-1);
      assert(current?.payload.case === 'ownerSnapshot');
      return current.payload.value;
    }
    await production.reset();
    try {
      const peer = await publicOpen(production);
      const arrivingObserver = await publicOpen(production);
      await commonArea(production, arrivingObserver);
      const observer = await resume(production, arrivingObserver);
      await through(production, peer, 'toiletDoor', 'toilet');
      await useTarget(production, peer, 'wardrobe');
      await approach(production, peer, 'wardrobe');
      const accepted = await intent(peer, { useTarget: { targetId: 'schoolUniform' } }, 1);
      expect(accepted).toMatchObject({ status: 1 });
      expect(clothingOwner(peer).actor?.outfit).toBe(WireOutfit.SCHOOL_UNIFORM);
      const before = state(peer);
      const count = frames(peer).filter(frame => frame.intentResult !== undefined).length;
      send(peer, { intent: { generation: before.generation, entry: before.entry ?? 0, request: accepted.request,
        useTarget: { targetId: 'schoolUniform' } } });
      await expect.poll(() => frames(peer).filter(frame => frame.intentResult !== undefined).length, { timeout: 2_000, interval: 1 }).toBe(count + 1);
      expect(clothingOwner(peer).actor?.outfit).toBe(WireOutfit.SCHOOL_UNIFORM);
      await tick(production, [peer], 1_000);
      expect(await intent(peer, { pause: {} }, 1)).toMatchObject({ status: 1 });
      expect(await intent(peer, { useTarget: { targetId: 'schoolUniform' } }, 1)).toMatchObject({ status: 2, refusal: 4 });
      expect(await intent(peer, { resume: {} }, 1)).toMatchObject({ status: 1 });
      await useTarget(production, peer, 'wardrobe');
      expect(await intent(peer, { useTarget: { targetId: 'schoolUniform' } }, 1)).toMatchObject({ status: 2, refusal: 3 });
      await useTarget(production, peer, 'wardrobe');
      await tick(production, [peer], 1_000);
      await approach(production, peer, 'leftDoor');
      expect(await intent(peer, { useTarget: { targetId: 'schoolUniform' } }, 1)).toMatchObject({ status: 2, refusal: 3 });
      expect(clothingOwner(peer).actor?.outfit).toBe(WireOutfit.SCHOOL_UNIFORM);
      expect(state(peer).inventory).toEqual(before.inventory);
      await expect.poll(() => snapshot(observer)?.players, { timeout: 2_000, interval: 1 }).toEqual([]);
      expect(hasRawText(observer, 'schoolUniform')).toBe(false);
      expect(hasRawText(observer, 'private-')).toBe(false);
    } finally { vi.unstubAllGlobals(); await production.clear(); }
  });

  it('authoritative clothing > carries uniform through timed lift travel and return while home clothes still refuse departure', async () => {
  const { Outfit: WireOutfit } = await import('./gen/gladius/meet/v2/meet_pb');
  const production = sharedAppFixture;

  function clothingOwner(peer: Pick<Peer, 'bytes'>): import('./gen/gladius/meet/v2/meet_pb').OwnerSnapshot {
    const current = peer.bytes.map(bytes => fromBinary(ServerFrameSchema, bytes))
      .filter(frame => frame.payload.case === 'ownerSnapshot').at(-1);
    assert(current?.payload.case === 'ownerSnapshot');
    return current.payload.value;
  }

  async function uniform(peer: Peer): Promise<void> {
    await through(production, peer, 'toiletDoor', 'toilet');
    await useTarget(production, peer, 'wardrobe');
    await useTarget(production, peer, 'schoolUniform');
    expect(clothingOwner(peer).actor).toMatchObject({ outfit: WireOutfit.SCHOOL_UNIFORM, kimonoOn: false });
    await through(production, peer, 'leftDoor', 'bedroom');
  }

  async function landing(peer: Peer): Promise<void> {
    await through(production, peer, 'door', 'hall');
    await through(production, peer, 'door', 'kitchen');
    await through(production, peer, 'door', 'corridor');
    await approach(production, peer, 'door');
    const floor = state(peer).profile.floor;
    if (!state(peer).place.lift?.doorsOpen || (state(peer).place.lift?.currentFloor ?? 0) !== floor) {
      expect(await intent(peer, { useTarget: { targetId: 'door' } }, 1)).toMatchObject({ status: 1 });
      for (let elapsed = 0; elapsed < 6_000 && (!state(peer).place.lift?.doorsOpen || state(peer).place.lift?.currentFloor !== floor); elapsed += 250) {
        await tick(production, [peer], 250);
      }
    }
    expect(state(peer).place.lift).toMatchObject({ doorsOpen: true, currentFloor: floor });
    await through(production, peer, 'door', 'lift');
    expect(clothingOwner(peer).place?.lift).toMatchObject({ fromFloor: floor, toFloor: 0, remainingMs: floor * 1_000 });
    await tick(production, [peer], floor * 1_000 - 1);
    expect(state(peer).place.room).toBe('lift');
    await tick(production, [peer], 500);
    expect(state(peer).place.room).toBe('lift');
    await tick(production, [peer], 1);
    await expect.poll(() => state(peer).place.room, { timeout: 2_000, interval: 1 }).toBe('ground');
    expect(clothingOwner(peer).actor).toMatchObject({ outfit: WireOutfit.SCHOOL_UNIFORM, kimonoOn: false });
  }

    await production.reset();
    try {
    const peer = await publicOpen(production, { floor: 3 });
    await through(production, peer, 'door', 'hall');
    await through(production, peer, 'door', 'kitchen');
    await approach(production, peer, 'door');
    expect(await intent(peer, { useTarget: { targetId: 'door' } }, 1)).toMatchObject({ status: 2, refusal: 8 });
    expect(state(peer).place.room).toBe('kitchen');
    await through(production, peer, 'leftDoor', 'hall');
    await through(production, peer, 'leftDoor', 'bedroom');
    await uniform(peer);
    const inventory = state(peer).inventory;
    await landing(peer);
    await through(production, peer, 'leftDoor', 'street');
    await through(production, peer, 'leftDoor', 'ground');
    await through(production, peer, 'door', 'lift');
    expect(clothingOwner(peer).place?.lift).toMatchObject({ fromFloor: 0, toFloor: 3, remainingMs: 3_000 });
    await tick(production, [peer], 3_499);
    expect(state(peer).place.room).toBe('lift');
    await tick(production, [peer], 1);
    await expect.poll(() => state(peer).place.instance, { timeout: 2_000, interval: 1 }).toBe('corridor-varketili-3');
    await through(production, peer, 'leftDoor', 'kitchen');
    expect(state(peer).inventory).toEqual(inventory);
    expect(clothingOwner(peer).actor?.outfit).toBe(WireOutfit.SCHOOL_UNIFORM);
    } finally { vi.unstubAllGlobals(); await production.clear(); }
  });

  it('authoritative clothing > admits a uniformed resident and preserves school education cafe and original return', async () => {
    const { Outfit: WireOutfit } = await import('./gen/gladius/meet/v2/meet_pb');
    const production = sharedAppFixture;
    function clothingOwner(peer: Pick<Peer, 'bytes'>): import('./gen/gladius/meet/v2/meet_pb').OwnerSnapshot {
      const current = peer.bytes.map(bytes => fromBinary(ServerFrameSchema, bytes))
        .filter(frame => frame.payload.case === 'ownerSnapshot').at(-1);
      assert(current?.payload.case === 'ownerSnapshot');
      return current.payload.value;
    }
    async function uniform(peer: Peer): Promise<void> {
      await through(production, peer, 'toiletDoor', 'toilet');
      await useTarget(production, peer, 'wardrobe');
      await useTarget(production, peer, 'schoolUniform');
      expect(clothingOwner(peer).actor).toMatchObject({ outfit: WireOutfit.SCHOOL_UNIFORM, kimonoOn: false });
      await through(production, peer, 'leftDoor', 'bedroom');
    }
    async function landing(peer: Peer): Promise<void> {
      await through(production, peer, 'door', 'hall');
      await through(production, peer, 'door', 'kitchen');
      await through(production, peer, 'door', 'corridor');
      await approach(production, peer, 'door');
      const floor = state(peer).profile.floor;
      if (!state(peer).place.lift?.doorsOpen || (state(peer).place.lift?.currentFloor ?? 0) !== floor) {
        expect(await intent(peer, { useTarget: { targetId: 'door' } }, 1)).toMatchObject({ status: 1 });
        for (let elapsed = 0; elapsed < 6_000 && (!state(peer).place.lift?.doorsOpen || state(peer).place.lift?.currentFloor !== floor); elapsed += 250) {
          await tick(production, [peer], 250);
        }
      }
      expect(state(peer).place.lift).toMatchObject({ doorsOpen: true, currentFloor: floor });
      await through(production, peer, 'door', 'lift');
      expect(clothingOwner(peer).place?.lift).toMatchObject({ fromFloor: floor, toFloor: 0, remainingMs: floor * 1_000 });
      await tick(production, [peer], floor * 1_000 - 1);
      expect(state(peer).place.room).toBe('lift');
      await tick(production, [peer], 500);
      expect(state(peer).place.room).toBe('lift');
      await tick(production, [peer], 1);
      await expect.poll(() => state(peer).place.room, { timeout: 2_000, interval: 1 }).toBe('ground');
      expect(clothingOwner(peer).actor).toMatchObject({ outfit: WireOutfit.SCHOOL_UNIFORM, kimonoOn: false });
    }
    async function schoolStreet(peer: Peer, route: 'resident' | 'visitor'): Promise<void> {
      await through(production, peer, 'leftDoor', 'street');
      if (route === 'visitor') {
        await through(production, peer, 'door', 'avlabari');
        expect(await intent(peer, { editProfile: { profile: { ...state(peer).profile, homeStop: 'varketili' } } }, 1)).toMatchObject({ status: 1 });
        await through(production, peer, 'leftDoor', 'avlabariStreet');
      }
    }
    async function attendSchool(route: 'resident' | 'visitor'): Promise<void> {
    const peer = await domainOpen(production, { profile: { homeStop: 'avlabari' }, soloTimeMs: 860_000 });
    await uniform(peer);
    await landing(peer);
    await schoolStreet(peer, route);
    const origin = state(peer).place;
    await through(production, peer, 'school', 'school98');
    expect(schoolOf(peer)).toMatchObject({ area: 2, returnRoute: route === 'resident' ? 2 : 3, phase: 1 });
    expect([2, 3]).toContain(schoolOf(peer)?.arrival);
    await approach(production, peer, 'classroomA');
    expect(await domainIntent(peer, { schoolUseTarget: { expectedRevision: schoolOf(peer)?.revision, targetId: 'classroomA' } })).toMatchObject({ status: 1 });
    await tick(production, [peer], 500);
    await expect.poll(() => state(peer).place.room, { timeout: 2_000, interval: 1 }).toBe('school98A');
    await approach(production, peer, 'teacher');
    expect(await domainIntent(peer, { schoolUseTarget: { expectedRevision: schoolOf(peer)?.revision, targetId: 'teacher' } })).toMatchObject({ status: 1 });
    const questionRevision = schoolOf(peer)?.revision;
    expect(await domainIntent(peer, { schoolAnswer: { expectedRevision: schoolOf(peer)?.revision, answerIndex: 0 } })).toMatchObject({ status: 1 });
    if (route === 'visitor') {
      const feedback = schoolOf(peer);
      expect(await domainIntent(peer, { schoolContinue: { expectedRevision: questionRevision } })).toMatchObject({ status: 2, refusal: 10 });
      expect(schoolOf(peer)).toEqual(feedback);
    }
    expect(await domainIntent(peer, { schoolContinue: { expectedRevision: schoolOf(peer)?.revision } })).toMatchObject({ status: 1 });
    await tick(production, [peer], 5_400);
    await expect.poll(() => schoolOf(peer)?.phase, { timeout: 2_000, interval: 1 }).toBe(5);
    for (const move of [1, 2, 3]) {
      expect(await domainIntent(peer, { schoolChoose: { expectedRevision: schoolOf(peer)?.revision, move } })).toMatchObject({ status: 1 });
      expect(schoolOf(peer)?.completed ?? 0).toBe(0);
      await tick(production, [peer], 1_500);
      await expect.poll(() => schoolOf(peer)?.phase, { timeout: 2_000, interval: 1 }).toBe(move === 3 ? 7 : 5);
    }
    expect(schoolOf(peer)?.completed).toBe(1);
    expect(await domainIntent(peer, { schoolClose: { expectedRevision: schoolOf(peer)?.revision } })).toMatchObject({ status: 1 });
    for (const [targetId, room] of [['hall', 'school98'], ['cafe', 'school98Cafe']] as const) {
      await approach(production, peer, targetId);
      expect(await domainIntent(peer, { schoolUseTarget: { expectedRevision: schoolOf(peer)?.revision, targetId } })).toMatchObject({ status: 1 });
      await tick(production, [peer], 500);
      await expect.poll(() => state(peer).place.room, { timeout: 2_000, interval: 1 }).toBe(room);
    }
    await approach(production, peer, 'counter');
    expect(await domainIntent(peer, { schoolUseTarget: { expectedRevision: schoolOf(peer)?.revision, targetId: 'counter' } })).toMatchObject({ status: 1 });
    expect(await domainIntent(peer, { schoolServe: { expectedRevision: schoolOf(peer)?.revision, snack: 1 } })).toMatchObject({ status: 1 });
    expect(domainOwner(peer)?.inventory.slots).toEqual([{ index: 0, item: 'apple' }]);
    await approach(production, peer, 'hall');
    expect(await domainIntent(peer, { schoolUseTarget: { expectedRevision: schoolOf(peer)?.revision, targetId: 'hall' } })).toMatchObject({ status: 1 });
    await tick(production, [peer], 500);
    await expect.poll(() => state(peer).place.room, { timeout: 2_000, interval: 1 }).toBe('school98');
    await through(production, peer, 'leftDoor', origin.room);
    expect(state(peer).place.instance).toBe(origin.instance);
    expect(schoolOf(peer)?.completed).toBe(1);
    expect(clothingOwner(peer).actor?.outfit).toBe(WireOutfit.SCHOOL_UNIFORM);
    }
    await production.reset();
    try { await attendSchool('resident'); } finally { vi.unstubAllGlobals(); await production.clear(); }
  });

  it('authoritative clothing > admits a uniformed visitor and preserves school education cafe and original return', async () => {
    const { Outfit: WireOutfit } = await import('./gen/gladius/meet/v2/meet_pb');
    const production = sharedAppFixture;
    function clothingOwner(peer: Pick<Peer, 'bytes'>): import('./gen/gladius/meet/v2/meet_pb').OwnerSnapshot {
      const current = peer.bytes.map(bytes => fromBinary(ServerFrameSchema, bytes))
        .filter(frame => frame.payload.case === 'ownerSnapshot').at(-1);
      assert(current?.payload.case === 'ownerSnapshot');
      return current.payload.value;
    }
    async function uniform(peer: Peer): Promise<void> {
      await through(production, peer, 'toiletDoor', 'toilet');
      await useTarget(production, peer, 'wardrobe');
      await useTarget(production, peer, 'schoolUniform');
      expect(clothingOwner(peer).actor).toMatchObject({ outfit: WireOutfit.SCHOOL_UNIFORM, kimonoOn: false });
      await through(production, peer, 'leftDoor', 'bedroom');
    }
    async function landing(peer: Peer): Promise<void> {
      await through(production, peer, 'door', 'hall');
      await through(production, peer, 'door', 'kitchen');
      await through(production, peer, 'door', 'corridor');
      await approach(production, peer, 'door');
      const floor = state(peer).profile.floor;
      if (!state(peer).place.lift?.doorsOpen || (state(peer).place.lift?.currentFloor ?? 0) !== floor) {
        expect(await intent(peer, { useTarget: { targetId: 'door' } }, 1)).toMatchObject({ status: 1 });
        for (let elapsed = 0; elapsed < 6_000 && (!state(peer).place.lift?.doorsOpen || state(peer).place.lift?.currentFloor !== floor); elapsed += 250) {
          await tick(production, [peer], 250);
        }
      }
      expect(state(peer).place.lift).toMatchObject({ doorsOpen: true, currentFloor: floor });
      await through(production, peer, 'door', 'lift');
      expect(clothingOwner(peer).place?.lift).toMatchObject({ fromFloor: floor, toFloor: 0, remainingMs: floor * 1_000 });
      await tick(production, [peer], floor * 1_000 - 1);
      expect(state(peer).place.room).toBe('lift');
      await tick(production, [peer], 500);
      expect(state(peer).place.room).toBe('lift');
      await tick(production, [peer], 1);
      await expect.poll(() => state(peer).place.room, { timeout: 2_000, interval: 1 }).toBe('ground');
      expect(clothingOwner(peer).actor).toMatchObject({ outfit: WireOutfit.SCHOOL_UNIFORM, kimonoOn: false });
    }
    async function schoolStreet(peer: Peer, route: 'resident' | 'visitor'): Promise<void> {
      await through(production, peer, 'leftDoor', 'street');
      if (route === 'visitor') {
        await through(production, peer, 'door', 'avlabari');
        expect(await intent(peer, { editProfile: { profile: { ...state(peer).profile, homeStop: 'varketili' } } }, 1)).toMatchObject({ status: 1 });
        await through(production, peer, 'leftDoor', 'avlabariStreet');
      }
    }
    async function attendSchool(route: 'resident' | 'visitor'): Promise<void> {
      const peer = await domainOpen(production, { profile: { homeStop: 'avlabari' }, soloTimeMs: 860_000 });
      await uniform(peer);
      await landing(peer);
      await schoolStreet(peer, route);
      const origin = state(peer).place;
      await through(production, peer, 'school', 'school98');
      expect(schoolOf(peer)).toMatchObject({ area: 2, returnRoute: route === 'resident' ? 2 : 3, phase: 1 });
      expect([2, 3]).toContain(schoolOf(peer)?.arrival);
      await approach(production, peer, 'classroomA');
      expect(await domainIntent(peer, { schoolUseTarget: { expectedRevision: schoolOf(peer)?.revision, targetId: 'classroomA' } })).toMatchObject({ status: 1 });
      await tick(production, [peer], 500);
      await expect.poll(() => state(peer).place.room, { timeout: 2_000, interval: 1 }).toBe('school98A');
      await approach(production, peer, 'teacher');
      expect(await domainIntent(peer, { schoolUseTarget: { expectedRevision: schoolOf(peer)?.revision, targetId: 'teacher' } })).toMatchObject({ status: 1 });
      const questionRevision = schoolOf(peer)?.revision;
      expect(await domainIntent(peer, { schoolAnswer: { expectedRevision: schoolOf(peer)?.revision, answerIndex: 0 } })).toMatchObject({ status: 1 });
      if (route === 'visitor') {
        const feedback = schoolOf(peer);
        expect(await domainIntent(peer, { schoolContinue: { expectedRevision: questionRevision } })).toMatchObject({ status: 2, refusal: 10 });
        expect(schoolOf(peer)).toEqual(feedback);
      }
      expect(await domainIntent(peer, { schoolContinue: { expectedRevision: schoolOf(peer)?.revision } })).toMatchObject({ status: 1 });
      await tick(production, [peer], 5_400);
      await expect.poll(() => schoolOf(peer)?.phase, { timeout: 2_000, interval: 1 }).toBe(5);
      for (const move of [1, 2, 3]) {
        expect(await domainIntent(peer, { schoolChoose: { expectedRevision: schoolOf(peer)?.revision, move } })).toMatchObject({ status: 1 });
        expect(schoolOf(peer)?.completed ?? 0).toBe(0);
        await tick(production, [peer], 1_500);
        await expect.poll(() => schoolOf(peer)?.phase, { timeout: 2_000, interval: 1 }).toBe(move === 3 ? 7 : 5);
      }
      expect(schoolOf(peer)?.completed).toBe(1);
      expect(await domainIntent(peer, { schoolClose: { expectedRevision: schoolOf(peer)?.revision } })).toMatchObject({ status: 1 });
      for (const [targetId, room] of [['hall', 'school98'], ['cafe', 'school98Cafe']] as const) {
        await approach(production, peer, targetId);
        expect(await domainIntent(peer, { schoolUseTarget: { expectedRevision: schoolOf(peer)?.revision, targetId } })).toMatchObject({ status: 1 });
        await tick(production, [peer], 500);
        await expect.poll(() => state(peer).place.room, { timeout: 2_000, interval: 1 }).toBe(room);
      }
      await approach(production, peer, 'counter');
      expect(await domainIntent(peer, { schoolUseTarget: { expectedRevision: schoolOf(peer)?.revision, targetId: 'counter' } })).toMatchObject({ status: 1 });
      expect(await domainIntent(peer, { schoolServe: { expectedRevision: schoolOf(peer)?.revision, snack: 1 } })).toMatchObject({ status: 1 });
      expect(domainOwner(peer)?.inventory.slots).toEqual([{ index: 0, item: 'apple' }]);
      await approach(production, peer, 'hall');
      expect(await domainIntent(peer, { schoolUseTarget: { expectedRevision: schoolOf(peer)?.revision, targetId: 'hall' } })).toMatchObject({ status: 1 });
      await tick(production, [peer], 500);
      await expect.poll(() => state(peer).place.room, { timeout: 2_000, interval: 1 }).toBe('school98');
      await through(production, peer, 'leftDoor', origin.room);
      expect(state(peer).place.instance).toBe(origin.instance);
      expect(schoolOf(peer)?.completed).toBe(1);
      expect(clothingOwner(peer).actor?.outfit).toBe(WireOutfit.SCHOOL_UNIFORM);
    }
    await production.reset();
    try { await attendSchool('visitor'); } finally { vi.unstubAllGlobals(); await production.clear(); }
  });

  it('authoritative clothing > refuses kimono at the resident school entrance without arrival credit', async () => {
    const production = sharedAppFixture;
    async function schoolStreet(peer: Peer, route: 'resident' | 'visitor'): Promise<void> {
      await through(production, peer, 'leftDoor', 'street');
      if (route === 'visitor') {
        await through(production, peer, 'door', 'avlabari');
        expect(await intent(peer, { editProfile: { profile: { ...state(peer).profile, homeStop: 'varketili' } } }, 1)).toMatchObject({ status: 1 });
        await through(production, peer, 'leftDoor', 'avlabariStreet');
      }
    }
    async function refuseSchool(route: 'resident' | 'visitor'): Promise<void> {
    const peer = await domainOpen(production, { profile: { homeStop: 'avlabari' }, soloTimeMs: 860_000 });
    await commonArea(production, peer);
    await schoolStreet(peer, route);
    await approach(production, peer, 'school');
    const before = state(peer);
    const school = schoolOf(peer);
    expect(await intent(peer, { useTarget: { targetId: 'school' } }, 1)).toMatchObject({ status: 2, refusal: 8 });
    await tick(production, [peer], 500);
    expect(state(peer).place).toEqual(before.place);
    expect(state(peer).entry).toBe(before.entry);
    expect(state(peer).core.transition).toBeUndefined();
    expect(schoolOf(peer)).toEqual(school);
    expect(schoolOf(peer)?.arrival).toBe(1);
    }
    await production.reset();
    try { await refuseSchool('resident'); } finally { vi.unstubAllGlobals(); await production.clear(); }
  });

  it('authoritative clothing > refuses kimono at the visitor school entrance without arrival credit', async () => {
    const production = sharedAppFixture;
    async function schoolStreet(peer: Peer, route: 'resident' | 'visitor'): Promise<void> {
      await through(production, peer, 'leftDoor', 'street');
      if (route === 'visitor') {
        await through(production, peer, 'door', 'avlabari');
        expect(await intent(peer, { editProfile: { profile: { ...state(peer).profile, homeStop: 'varketili' } } }, 1)).toMatchObject({ status: 1 });
        await through(production, peer, 'leftDoor', 'avlabariStreet');
      }
    }
    async function refuseSchool(route: 'resident' | 'visitor'): Promise<void> {
      const peer = await domainOpen(production, { profile: { homeStop: 'avlabari' }, soloTimeMs: 860_000 });
      await commonArea(production, peer);
      await schoolStreet(peer, route);
      await approach(production, peer, 'school');
      const before = state(peer);
      const school = schoolOf(peer);
      expect(await intent(peer, { useTarget: { targetId: 'school' } }, 1)).toMatchObject({ status: 2, refusal: 8 });
      await tick(production, [peer], 500);
      expect(state(peer).place).toEqual(before.place);
      expect(state(peer).entry).toBe(before.entry);
      expect(state(peer).core.transition).toBeUndefined();
      expect(schoolOf(peer)).toEqual(school);
      expect(schoolOf(peer)?.arrival).toBe(1);
    }
    await production.reset();
    try { await refuseSchool('visitor'); } finally { vi.unstubAllGlobals(); await production.clear(); }
  });

  it('authoritative clothing > refuses uniform club entry before late push-ups or automatic training can start', async () => {
    const { Outfit: WireOutfit } = await import('./gen/gladius/meet/v2/meet_pb');
    const production = sharedAppFixture;
    function clothingOwner(peer: Pick<Peer, 'bytes'>): import('./gen/gladius/meet/v2/meet_pb').OwnerSnapshot {
      const current = peer.bytes.map(bytes => fromBinary(ServerFrameSchema, bytes))
        .filter(frame => frame.payload.case === 'ownerSnapshot').at(-1);
      assert(current?.payload.case === 'ownerSnapshot');
      return current.payload.value;
    }
    async function uniform(peer: Peer): Promise<void> {
      await through(production, peer, 'toiletDoor', 'toilet');
      await useTarget(production, peer, 'wardrobe');
      await useTarget(production, peer, 'schoolUniform');
      expect(clothingOwner(peer).actor).toMatchObject({ outfit: WireOutfit.SCHOOL_UNIFORM, kimonoOn: false });
      await through(production, peer, 'leftDoor', 'bedroom');
    }
    async function landing(peer: Peer): Promise<void> {
      await through(production, peer, 'door', 'hall');
      await through(production, peer, 'door', 'kitchen');
      await through(production, peer, 'door', 'corridor');
      await approach(production, peer, 'door');
      const floor = state(peer).profile.floor;
      if (!state(peer).place.lift?.doorsOpen || (state(peer).place.lift?.currentFloor ?? 0) !== floor) {
        expect(await intent(peer, { useTarget: { targetId: 'door' } }, 1)).toMatchObject({ status: 1 });
        for (let elapsed = 0; elapsed < 6_000 && (!state(peer).place.lift?.doorsOpen || state(peer).place.lift?.currentFloor !== floor); elapsed += 250) {
          await tick(production, [peer], 250);
        }
      }
      expect(state(peer).place.lift).toMatchObject({ doorsOpen: true, currentFloor: floor });
      await through(production, peer, 'door', 'lift');
      expect(clothingOwner(peer).place?.lift).toMatchObject({ fromFloor: floor, toFloor: 0, remainingMs: floor * 1_000 });
      await tick(production, [peer], floor * 1_000 - 1);
      expect(state(peer).place.room).toBe('lift');
      await tick(production, [peer], 500);
      expect(state(peer).place.room).toBe('lift');
      await tick(production, [peer], 1);
      await expect.poll(() => state(peer).place.room, { timeout: 2_000, interval: 1 }).toBe('ground');
      expect(clothingOwner(peer).actor).toMatchObject({ outfit: WireOutfit.SCHOOL_UNIFORM, kimonoOn: false });
    }
    await production.reset();
    try {
    const peer = await publicOpen(production, { homeStop: 'technicalUniversity' }, 2_041_000);
    await uniform(peer);
    await landing(peer);
    await through(production, peer, 'leftDoor', 'street');
    await through(production, peer, 'door', 'technicalUniversity');
    await through(production, peer, 'door', 'universityStreet');
    await through(production, peer, 'door', 'clubStreet');
    await approach(production, peer, 'leftDoor');
    const before = clothingOwner(peer);
    expect(await intent(peer, { useTarget: { targetId: 'leftDoor' } }, 1)).toMatchObject({ status: 2, refusal: 8 });
    for (const club of [{ action: 1 }, { action: 2 }, { action: 3 }, { action: 5, move: 1 }]) {
      expect(await intent(peer, { club }, 1)).toMatchObject({ status: 2, refusal: 2 });
    }
    await tick(production, [peer], 2_000);
    expect(clothingOwner(peer).core?.club).toEqual(before.core?.club);
    expect(state(peer).place.room).toBe('clubStreet');
    expect(state(peer).entry).toBe(Number(before.entry));
    expect(state(peer).actor.pose).toBe(1);
    } finally { vi.unstubAllGlobals(); await production.clear(); }
  });

  it('authoritative clothing > publishes only confirmed uniform appearance through profile edits pause and reconnect', async () => {
    const { Outfit: WireOutfit } = await import('./gen/gladius/meet/v2/meet_pb');
    const production = sharedAppFixture;
    function clothingOwner(peer: Pick<Peer, 'bytes'>): import('./gen/gladius/meet/v2/meet_pb').OwnerSnapshot {
      const current = peer.bytes.map(bytes => fromBinary(ServerFrameSchema, bytes))
        .filter(frame => frame.payload.case === 'ownerSnapshot').at(-1);
      assert(current?.payload.case === 'ownerSnapshot');
      return current.payload.value;
    }
    async function uniform(peer: Peer): Promise<void> {
      await through(production, peer, 'toiletDoor', 'toilet');
      await useTarget(production, peer, 'wardrobe');
      await useTarget(production, peer, 'schoolUniform');
      expect(clothingOwner(peer).actor).toMatchObject({ outfit: WireOutfit.SCHOOL_UNIFORM, kimonoOn: false });
      await through(production, peer, 'leftDoor', 'bedroom');
    }
    async function landing(peer: Peer): Promise<void> {
      await through(production, peer, 'door', 'hall');
      await through(production, peer, 'door', 'kitchen');
      await through(production, peer, 'door', 'corridor');
      await approach(production, peer, 'door');
      const floor = state(peer).profile.floor;
      if (!state(peer).place.lift?.doorsOpen || (state(peer).place.lift?.currentFloor ?? 0) !== floor) {
        expect(await intent(peer, { useTarget: { targetId: 'door' } }, 1)).toMatchObject({ status: 1 });
        for (let elapsed = 0; elapsed < 6_000 && (!state(peer).place.lift?.doorsOpen || state(peer).place.lift?.currentFloor !== floor); elapsed += 250) {
          await tick(production, [peer], 250);
        }
      }
      expect(state(peer).place.lift).toMatchObject({ doorsOpen: true, currentFloor: floor });
      await through(production, peer, 'door', 'lift');
      expect(clothingOwner(peer).place?.lift).toMatchObject({ fromFloor: floor, toFloor: 0, remainingMs: floor * 1_000 });
      await tick(production, [peer], floor * 1_000 - 1);
      expect(state(peer).place.room).toBe('lift');
      await tick(production, [peer], 500);
      expect(state(peer).place.room).toBe('lift');
      await tick(production, [peer], 1);
      await expect.poll(() => state(peer).place.room, { timeout: 2_000, interval: 1 }).toBe('ground');
      expect(clothingOwner(peer).actor).toMatchObject({ outfit: WireOutfit.SCHOOL_UNIFORM, kimonoOn: false });
    }
    await production.reset();
    try {
    const peer = await publicOpen(production, { belt: 3 });
    const observer = await publicOpen(production);
    await commonArea(production, observer);
    const firstPeerFrame = observer.bytes.length;
    await uniform(peer);
    expect(snapshot(observer)?.players ?? []).toEqual([]);
    await landing(peer);
    await reciprocal(peer, observer);
    const publicClothing = () => observer.bytes.map(bytes => fromBinary(ServerFrameSchema, bytes))
      .filter(frame => frame.payload.case === 'players').at(-1)?.payload;
    await expect.poll(() => {
      const payload = publicClothing();
      return payload?.case === 'players' ? payload.value.players[0]?.character?.outfit : undefined;
    }, { timeout: 2_000, interval: 1 }).toBe(WireOutfit.SCHOOL_UNIFORM);
    const browser = await attachBrowser(production, peer);
    try {
      expect(browser.session.owner()?.actor).toMatchObject({ outfit: 'schoolUniform', kimonoOn: false });
      await browser.intent({ kind: 'pause' });
      const paused = browser.session.owner();
      expect(paused?.actor.outfit).toBe('schoolUniform');
      expect(await intent(observer, { useTarget: { targetId: 'schoolUniform' } }, 1)).toMatchObject({ status: 2, refusal: 3 });
      await browser.intent({ kind: 'edit-profile', profile: { gender: 'girl', age: 8, kimono: 'blue', belt: 'grey-white', homeStop: 'varketili', floor: 1 } });
      expect(browser.session.owner()?.actor).toEqual(paused?.actor);
      await expect.poll(() => {
        const payload = publicClothing();
        const character = payload?.case === 'players' ? payload.value.players[0]?.character : undefined;
        return { outfit: character?.outfit, belt: character?.belt, kimono: character?.kimono, busy: character?.busy };
      }, { timeout: 2_000, interval: 1 }).toEqual({ outfit: WireOutfit.SCHOOL_UNIFORM, belt: undefined, kimono: 'blue', busy: true });
      await browser.intent({ kind: 'resume' });
      await browser.close();
      vi.unstubAllGlobals();
      const recovered = await resume(production, browser.observation);
      expect(clothingOwner(recovered).actor).toMatchObject({ outfit: WireOutfit.SCHOOL_UNIFORM, kimonoOn: false });
      expect(clothingOwner(recovered).inventory).toEqual(clothingOwner(browser.observation).inventory);
      const publicFrames = observer.bytes.slice(firstPeerFrame).map(bytes => fromBinary(ServerFrameSchema, bytes))
        .filter(frame => frame.payload.case === 'players');
      for (const frame of publicFrames) {
        if (frame.payload.case !== 'players') continue;
        expect(frame.payload.value.players.every(player => player.character?.belt === undefined)).toBe(true);
      }
      for (const text of ['schoolUniform', 'wardrobe', 'kitchen.fridge', 'resumeCredential', 'school-day']) {
        expect(observer.bytes.slice(firstPeerFrame).some(bytes => new TextDecoder().decode(bytes).includes(text))).toBe(false);
      }
    } finally { await browser.close(); }
    } finally { vi.unstubAllGlobals(); await production.clear(); }
  });

describe('server', () => {
const APP_SEED: BootstrapSeed = {
  soloTimeMs: 480_000,
  profile: { gender: 'girl', age: 8, kimono: 'black', belt: 'white', homeStop: 'varketili', floor: 1 },
  inventory: { slots: [undefined, undefined, undefined, undefined] },
};



const fixture = sharedMeetFixture;
const production = sharedAppFixture;

beforeEach(async () => {
  await fixture.reset();
  await production.reset();
  const store = new Map<string, string>();
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); }, removeItem: (key: string) => { store.delete(key); } });
});
afterEach(async () => { vi.unstubAllGlobals(); await fixture.clear(); await production.clear(); });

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
});

describe('browser', () => {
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
});

describe('source-reboarding', () => {
beforeEach(() => { vi.useFakeTimers(); englishDevice(); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); });

describe('source-corrected scheduled reboarding', () => {
  it.each(['forward correction', 'backward correction', 'demotion'] as const)(
    'keeps the remaining origin stop without claiming a new public run after %s', (transition) => {
      const meeting = new FakeMeeting();
      meetIn(meeting);
      const clock = new GameClock();
      clock.applySession({ epoch: EPOCH, sequence: 1, mode: 'shared', gameTimeMs: 480_750 });
      const game = new FakeGame({ room: 'varketili', from: 'street', kimonoOn: true }, { clock });
      goThroughTrainDoors(game, 'firstTrain');
      expect(meeting.sent.at(-1)?.place).toBe('ft-480000');
      clock.applySession({ epoch: EPOCH, sequence: 2, mode: 'shared', gameTimeMs: 481_000 });
      const epoch = 'abcdef0123456789abcdef0123456789';
      const correctedNow = transition === 'forward correction' ? 900_000 : transition === 'backward correction' ? 480_000 : 481_000;
      if (transition === 'demotion') clock.applySession({ epoch: EPOCH, sequence: 3, mode: 'solo', gameTimeMs: correctedNow });
      else {
        clock.disconnect();
        clock.applySession({ epoch, sequence: 1, mode: 'shared', gameTimeMs: correctedNow });
      }
      game.resize({ width: 820, height: 1180 });
      game.run(20);
      expect(game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(1);
      expect(game.texts()).toContain(TEXTS.en.stations.varketili);
      goThroughTrainDoors(game, 'varketili');
      goThroughTrainDoors(game, 'firstTrain');
      expect(meeting.sent.at(-1)?.place).toMatch(/^[A-Za-z0-9-]{1,32}$/);
      expect(meeting.sent.at(-1)?.place).not.toBe('firstTrain');
      expect(meeting.sent.at(-1)?.place).not.toMatch(/^(ft|ftb|st|stb)-/);
      expect(game.texts()).toContain(TEXTS.en.stations.varketili);
      let sequence = 1;
      const at = (gameTimeMs: number): void => {
        if (clock.shared()) clock.applySession({ epoch, sequence: ++sequence, mode: 'shared', gameTimeMs });
        else clock.run(3 * (gameTimeMs - clock.totalMs()));
        game.run(20);
      };
      at(correctedNow + 999);
      expect(game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(1);
      at(correctedNow + 1_000);
      expect(game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(0);
      expect(game.texts()).toContain(TEXTS.en.stations.samgori);
      at(correctedNow + 2_000);
      expect(game.pictures(TRAIN_DOORS_OPEN)).toHaveLength(1);
      goThroughTrainDoors(game, 'samgori');
    },
  );
});
});

describe('testserver fixture cleanup', () => {
  it('terminates the detached process group if start() times out before readiness', async () => {
    const fixture = new Fixture('meet', {
      command: process.execPath,
      args: ['-e', 'setInterval(() => {}, 1000)'],
      startTimeoutMs: 80,
    });
    const starting = fixture.start();
    const pid = fixture.pid;
    assert(pid !== undefined);
    await expect(starting).rejects.toThrow();
    expect(() => process.kill(pid, 0)).toThrow();
  });

  it('shuts down and terminates the detached process group when clear() fails during stop()', async () => {
    const fixture = new Fixture('meet', {
      command: process.execPath,
      args: ['-e', 'console.log("http://127.0.0.1:9"); process.stdin.resume(); setInterval(() => {}, 1000)'],
      startTimeoutMs: 5_000,
      stopTimeoutMs: 80,
    });
    await fixture.start();
    const pid = fixture.pid;
    assert(pid !== undefined);
    vi.spyOn(fixture, 'clear').mockRejectedValueOnce(new Error('socket close timeout'));
    await expect(fixture.stop()).rejects.toThrow('socket close timeout');
    expect(() => process.kill(pid, 0)).toThrow();
  });
});

describe('combat authority', () => {
  const production = sharedAppFixture;
  beforeEach(() => production.reset());
  afterEach(async () => { vi.unstubAllGlobals(); await production.clear(); });

  async function uniformStreetPair(): Promise<readonly [Peer, Peer]> {
    const fighter = await publicOpen(production);
    const pupil = await publicOpen(production);
    await commonArea(production, fighter);
    await through(production, fighter, 'leftDoor', 'street');
    await through(production, pupil, 'toiletDoor', 'toilet');
    await useTarget(production, pupil, 'wardrobe');
    await useTarget(production, pupil, 'schoolUniform');
    expect(combatOwner(pupil)?.actor).toMatchObject({ outfit: 3, kimonoOn: false });
    await through(production, pupil, 'leftDoor', 'bedroom');
    for (const room of ['hall', 'kitchen', 'corridor']) await through(production, pupil, 'door', room);
    await approach(production, pupil, 'door');
    const floor = state(pupil).profile.floor;
    if (!state(pupil).place.lift?.doorsOpen || state(pupil).place.lift?.currentFloor !== floor) {
      expect(await intent(pupil, { useTarget: { targetId: 'door' } }, 1)).toMatchObject({ status: 1 });
      for (let elapsed = 0; elapsed < 6_000 && (!state(pupil).place.lift?.doorsOpen || state(pupil).place.lift?.currentFloor !== floor); elapsed += 250) {
        await tick(production, [pupil], 250);
      }
    }
    await through(production, pupil, 'door', 'lift');
    await tick(production, [pupil], floor * 1_000 + 500);
    await expect.poll(() => state(pupil).place.room, { timeout: 2_000, interval: 1 }).toBe('ground');
    await through(production, pupil, 'leftDoor', 'street');
    await walk(production, pupil, { x: state(fighter).actor.worldX, reach: 1 });
    await reciprocal(fighter, pupil);
    expect([combatOwner(fighter)?.actor?.kimonoOn, combatOwner(pupil)?.actor?.outfit]).toEqual([true, 3]);
    return [fighter, pupil];
  }

  it('keeps attack and defense choices independent and owner private', async () => {
    const [first, second] = await combatPair(production);
    const inventory = combatOwner(first)?.inventory;
    expect(await combatSubmit(first, { body: { case: 'combatSelect', value: { slot: 1, move: 2 } } })).toMatchObject({ status: 1 });
    expect(combatOwner(first)?.core?.combat).toMatchObject({ attack: 2, defense: 4 });
    expect(await combatSubmit(first, { body: { case: 'combatSelect', value: { slot: 2, move: 5 } } })).toMatchObject({ status: 1 });
    expect(combatOwner(first)?.core?.combat).toMatchObject({ attack: 2, defense: 5 });
    expect(combatOwner(first)?.core?.combat?.active).toBeUndefined();
    expect(combatOwner(first)?.inventory).toEqual(inventory);
    await expect.poll(() => combatPlayers(second)?.players.length, { timeout: 2_000, interval: 1 }).toBe(1);
    expect(combatPlayers(second)?.players[0]?.character?.combat).toBeUndefined();
    expect(combatOwner(second)?.core?.combat?.active).toBeUndefined();
  });

  it('refuses a move when the chosen kimono is not actually worn', async () => {
    const peer = await publicOpen(production);
    const before = combatOwner(peer);
    expect(before?.profile?.kimono).toBe('black');
    expect(before?.actor?.kimonoOn).toBe(false);
    expect(await combatSubmit(peer, { body: { case: 'combatUse', value: { slot: 1 } } })).toMatchObject({ status: 2, refusal: 8 });
    expect(combatOwner(peer)?.actor).toEqual(before?.actor);
    expect(combatOwner(peer)?.inventory).toEqual(before?.inventory);
  });

  it('demonstrates alone in a private room without changing possessions lessons or shared pace', async () => {
    const peer = await domainOpen(production, { inventory: { slots: [
      { index: 0, item: 'apple', sourceId: 'kitchen.fridge.apple' },
      { index: 1, item: 'plate', sourceId: 'kitchen.wallCabinet.plate' },
      { index: 2, item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', waterBottle: { remainingSips: 7 } },
      { index: 3, item: 'soap', sourceId: 'toilet.washCabinet.soap' },
    ], selected: 2 } });
    const observer = await open(production, { ...SEED, inventory: { ...SEED.inventory, using: { slot: 0, elapsedMs: 400 } } });
    expect(await intent(observer, { pause: {} }, 1)).toMatchObject({ status: 1 });
    await through(production, peer, 'toiletDoor', 'toilet');
    await useTarget(production, peer, 'wardrobe');
    await useTarget(production, peer, 'kimono');
    const before = combatOwner(peer);
    const other = combatOwner(observer);
    expect(await combatSubmit(peer, { body: { case: 'combatUse', value: { slot: 2 } } })).toMatchObject({ status: 1 });
    expect(combatOwner(peer)?.core?.combat?.active).toMatchObject({ role: 1, move: 4, phase: 1, durationMs: 1950 });
    expect(combatOwner(peer)?.core?.combat?.active?.opponentId).toBeUndefined();
    await production.advance(900);
    await expect.poll(() => combatOwner(peer)?.core?.combat?.active, { timeout: 2_000, interval: 1 }).toMatchObject({ phase: 2, result: 7 });
    await production.advance(1050);
    await expect.poll(() => combatOwner(peer)?.core?.combat?.active, { timeout: 2_000, interval: 1 }).toBeUndefined();
    await expect.poll(() => combatOwner(observer)?.gameTimeMs, { timeout: 2_000, interval: 1 }).toBeCloseTo((other?.gameTimeMs ?? 0) + 650, 1);
    expect(combatOwner(peer)?.inventory).toEqual(before?.inventory);
    expect(combatOwner(peer)?.sources).toEqual(before?.sources);
    expect(combatOwner(peer)?.domains).toEqual(before?.domains);
    expect(combatOwner(peer)?.core?.club).toEqual(before?.core?.club);
    expect(combatOwner(observer)?.inventory).toEqual(other?.inventory);
    expect(snapshot(peer)?.players ?? []).toEqual([]);
    expect(snapshot(observer)?.players ?? []).toEqual([]);
    expect(authorityFrames(observer).filter((frame) => frame.session !== undefined).at(-1)?.session?.mode).toBe(2);
  });

  it('refuses paused combat without advancing unfinished private use or changing another owner', async () => {
    const first = await open(production, SEED);
    const second = await publicOpen(production);
    await commonArea(production, first);
    expect(await intent(first, { useSelected: { action: 1 } }, 1)).toMatchObject({ status: 1 });
    expect(await intent(first, { pause: {} }, 1)).toMatchObject({ status: 1 });
    const before = combatOwner(first);
    const other = combatOwner(second);
    expect(await combatSubmit(first, { body: { case: 'combatUse', value: { slot: 1 } } })).toMatchObject({ status: 2, refusal: 4 });
    expect(combatOwner(first)?.inventory).toEqual(before?.inventory);
    expect(combatOwner(first)?.actor).toEqual(before?.actor);
    expect(combatOwner(second)?.domains).toEqual(other?.domains);
    expect(combatOwner(second)?.actor).toEqual(other?.actor);
  });

  it('refuses combat during unfinished item use without replacing the selected portion', async () => {
    const peer = await open(production, SEED);
    await commonArea(production, peer);
    expect(await intent(peer, { useSelected: { action: 1 } }, 1)).toMatchObject({ status: 1 });
    await production.advance(400);
    await expect.poll(() => combatOwner(peer)?.inventory?.using?.elapsedMs, { timeout: 2_000, interval: 1 }).toBe(400);
    const before = combatOwner(peer);
    expect(await combatSubmit(peer, { body: { case: 'combatUse', value: { slot: 1 } } })).toMatchObject({ status: 2, refusal: 4 });
    expect(combatOwner(peer)?.inventory).toEqual(before?.inventory);
    expect(combatOwner(peer)?.sources).toEqual(before?.sources);
  });

  it('resolves a timely defense once through action recovery and the ordinary eligibility boundary', async () => {
    const [first, second] = await combatPair(production);
    expect(await combatSubmit(first, { body: { case: 'combatUse', value: { slot: 1, targetId: BigInt(onlyPeer(first).id) } } })).toMatchObject({ status: 1 });
    const id = combatOwner(first)?.core?.combat?.active?.id;
    expect(id).toBeGreaterThan(0n);
    await production.advance(899);
    expect(await combatSubmit(second, { body: { case: 'combatUse', value: { slot: 2, targetId: BigInt(onlyPeer(second).id) } } })).toMatchObject({ status: 1 });
    await production.advance(1);
    await expect.poll(() => [first, second].map((peer) => combatOwner(peer)?.core?.combat?.active), { timeout: 2_000, interval: 1 })
      .toEqual([expect.objectContaining({ id, phase: 2, result: 3, elapsedMs: 900 }), expect.objectContaining({ id, phase: 2, result: 3, elapsedMs: 900 })]);
    await production.advance(449);
    await expect.poll(() => combatOwner(first)?.core?.combat?.active?.elapsedMs, { timeout: 2_000, interval: 1 }).toBe(1349);
    expect(combatOwner(first)?.core?.combat?.active?.phase).toBe(2);
    await production.advance(1);
    await expect.poll(() => combatOwner(first)?.core?.combat?.active?.phase, { timeout: 2_000, interval: 1 }).toBe(3);
    await production.advance(599);
    expect(await combatSubmit(first, { body: { case: 'combatUse', value: { slot: 1 } } })).toMatchObject({ status: 2, refusal: 4 });
    await production.advance(1);
    await expect.poll(() => [first, second].map((peer) => combatOwner(peer)?.core?.combat?.active), { timeout: 2_000, interval: 1 }).toEqual([undefined, undefined]);
    expect(await combatSubmit(first, { body: { case: 'combatUse', value: { slot: 1 } } })).toMatchObject({ status: 1 });
  });

  it('refuses late reciprocal attacks and defenses without replacing the original exchange', async () => {
    const [first, second] = await combatPair(production);
    for (const { delay, slot } of [{ delay: 150, slot: 1 }, { delay: 900, slot: 2 }]) {
      expect(await combatSubmit(first, { body: { case: 'combatUse', value: { slot: 1, targetId: BigInt(onlyPeer(first).id) } } })).toMatchObject({ status: 1 });
      const id = combatOwner(first)?.core?.combat?.active?.id;
      await production.advance(delay);
      expect(await combatSubmit(second, { body: { case: 'combatUse', value: { slot, targetId: BigInt(onlyPeer(second).id) } } })).toMatchObject({ status: 2, refusal: 4 });
      expect(combatOwner(first)?.core?.combat?.active?.id).toBe(id);
      expect(combatOwner(second)?.core?.combat?.active?.id).toBe(id);
      if (delay === 150) {
        await production.advance(749);
        expect(await combatSubmit(second, { body: { case: 'combatUse', value: { slot: 2, targetId: BigInt(onlyPeer(second).id) } } })).toMatchObject({ status: 1 });
      }
      await production.advance(1950);
      await expect.poll(() => [first, second].map((peer) => combatOwner(peer)?.core?.combat?.active), { timeout: 2_000, interval: 1 }).toEqual([undefined, undefined]);
      await production.advance(1000);
    }
  });

  it('resolves all simultaneous move matchups and equal-move draws independently of receipt order', async () => {
    const [first, second] = await combatPair(production);
    for (const { left, right, result } of [
      { left: 1, right: 3, result: 1 }, { left: 3, right: 2, result: 1 }, { left: 2, right: 1, result: 1 },
      { left: 3, right: 1, result: 2 }, { left: 2, right: 3, result: 2 }, { left: 1, right: 2, result: 2 },
      { left: 1, right: 1, result: 5 }, { left: 2, right: 2, result: 5 }, { left: 3, right: 3, result: 5 },
    ]) {
      for (const order of [[first, second], [second, first]] as const) {
        expect(await combatSubmit(first, { body: { case: 'combatSelect', value: { slot: 1, move: left } } })).toMatchObject({ status: 1 });
        expect(await combatSubmit(second, { body: { case: 'combatSelect', value: { slot: 1, move: right } } })).toMatchObject({ status: 1 });
        expect(await combatSubmit(order[0], { body: { case: 'combatUse', value: { slot: 1, targetId: BigInt(onlyPeer(order[0]).id) } } })).toMatchObject({ status: 1 });
        await production.advance(149);
        expect(await combatSubmit(order[1], { body: { case: 'combatUse', value: { slot: 1, targetId: BigInt(onlyPeer(order[1]).id) } } })).toMatchObject({ status: 1 });
        await production.advance(751);
        await expect.poll(() => [first, second].map((peer) => combatOwner(peer)?.core?.combat?.active?.result), { timeout: 2_000, interval: 1 })
          .toEqual([result, result === 5 ? 5 : result === 1 ? 2 : 1]);
        expect(combatOwner(first)?.core?.combat?.active?.id).toBe(combatOwner(second)?.core?.combat?.active?.id);
        await production.advance(1050);
        await expect.poll(() => [first, second].map((peer) => combatOwner(peer)?.core?.combat?.active), { timeout: 2_000, interval: 1 }).toEqual([undefined, undefined]);
        if (result !== 5) {
          await production.advance(5_000);
          await production.advance(1_000);
        }
      }
    }
  });

  it('replays a resolved attack without allocating another exchange or restarting its elapsed time', async () => {
    const [first, second] = await combatPair(production);
    const body = { case: 'combatUse', value: { slot: 1, targetId: BigInt(onlyPeer(first).id) } } as const;
    const [result, response] = await Promise.all([
      combatSubmit(first, { body }),
      combatSubmit(second, { body: { case: 'combatUse', value: { slot: 1, targetId: BigInt(onlyPeer(second).id) } } }),
    ]);
    expect(result).toMatchObject({ status: 1 });
    expect(response).toMatchObject({ status: 1 });
    assert(result !== undefined);
    await production.advance(900);
    await expect.poll(() => [first, second].map((peer) => combatOwner(peer)?.core?.combat?.active?.result), { timeout: 2_000, interval: 1 }).toEqual([5, 5]);
    const before = [first, second].map((peer) => combatOwner(peer)?.core?.combat);
    expect(await combatSubmit(first, { body, request: result.request })).toMatchObject({ status: 1, request: result.request });
    expect([first, second].map((peer) => combatOwner(peer)?.core?.combat)).toEqual(before);
  });

  it('refuses repeated use and a third participant without splitting either owner', async () => {
    const [first, second] = await combatPair(production);
    const firstID = BigInt(onlyPeer(second).id);
    const secondID = BigInt(onlyPeer(first).id);
    const third = await publicOpen(production);
    await commonArea(production, third);
    await through(production, third, 'leftDoor', 'street');
    await walk(production, third, { x: state(first).actor.worldX, reach: 1 });
    await expect.poll(() => combatPlayers(third)?.players.length, { timeout: 2_000, interval: 1 }).toBe(2);
    expect(combatPlayers(third)?.players.map(({ id }) => id)).toContain(firstID);
    expect(await combatSubmit(first, { body: { case: 'combatUse', value: { slot: 1, targetId: secondID } } })).toMatchObject({ status: 1 });
    const exchange = combatOwner(first)?.core?.combat?.active;
    assert(exchange !== undefined);
    await expect.poll(() => combatOwner(second)?.core?.combat?.active, { timeout: 2_000, interval: 1 })
      .toMatchObject({ id: exchange.id, opponentId: firstID, role: 2, phase: 1, result: 0 });
    const before = [first, second].map((peer) => combatOwner(peer)?.core?.combat);
    expect(await combatSubmit(first, { body: { case: 'combatUse', value: { slot: 1, targetId: secondID } } })).toMatchObject({ status: 2, refusal: 4 });
    expect(await combatSubmit(third, { body: { case: 'combatUse', value: { slot: 1, targetId: firstID } } })).toMatchObject({ status: 2, refusal: 4 });
    expect([first, second].map((peer) => combatOwner(peer)?.core?.combat)).toEqual(before);
    expect(combatOwner(third)?.core?.combat?.active).toBeUndefined();
  });

  it('cancels both unfinished participants on settings and disconnect without awarding a win', async () => {
    const [first, second] = await combatPair(production);
    for (const reason of ['settings', 'disconnect']) {
      expect(await combatSubmit(first, { body: { case: 'combatUse', value: { slot: 1, targetId: BigInt(onlyPeer(first).id) } } })).toMatchObject({ status: 1 });
      await production.advance(100);
      if (reason === 'settings') {
        expect(await intent(first, { pause: {} }, 1)).toMatchObject({ status: 1 });
      } else {
        first.socket.close();
        await expect.poll(() => first.closeCode, { timeout: 2_000, interval: 1 }).toBeDefined();
      }
      await expect.poll(() => combatOwner(second)?.core?.combat?.active?.result, { timeout: 2_000, interval: 1 }).toBe(6);
      const recovered = reason === 'settings' ? first : await resume(production, first);
      expect(combatOwner(recovered)?.core?.combat?.active?.result).toBe(6);
      expect(await intent(recovered, { resume: {} }, 1)).toMatchObject({ status: 1 });
      await production.advance(600);
      await expect.poll(() => [recovered, second].map((peer) => combatOwner(peer)?.core?.combat?.active), { timeout: 2_000, interval: 1 }).toEqual([undefined, undefined]);
      await reciprocal(recovered, second);
      await production.advance(1000);
    }
  });

  it('keeps an already settled result when settings opens during recovery', async () => {
    const [first, second] = await combatPair(production);
    expect(await combatSubmit(first, { body: { case: 'combatUse', value: { slot: 1, targetId: BigInt(onlyPeer(first).id) } } })).toMatchObject({ status: 1 });
    await production.advance(1350);
    await expect.poll(() => [first, second].map((peer) => combatOwner(peer)?.core?.combat?.active?.result), { timeout: 2_000, interval: 1 }).toEqual([1, 2]);
    expect(await intent(first, { pause: {} }, 1)).toMatchObject({ status: 1 });
    expect([first, second].map((peer) => combatOwner(peer)?.core?.combat?.active?.result)).toEqual([1, 2]);
  });

  it('delivers one browser-confirmed street exchange and a drawing-only public projection', async () => {
    const [first, second] = await combatPair(production);
    const browser = await attachBrowser(production, first);
    try {
      await reciprocal(browser.observation, second);
      const positions = [combatOwner(browser.observation)?.actor?.worldX, combatOwner(second)?.actor?.worldX];
      await browser.intent({ kind: 'combat-select', slot: 'attack', move: 'single-leg' });
      await browser.intent({ kind: 'combat-use', slot: 'attack', targetId: onlyPeer(browser.observation).id });
      await production.advance(900);
      await expect.poll(() => browser.session.owner()?.core.combat?.active?.result, { timeout: 2_000, interval: 1 }).toBe('won');
      await expect.poll(() => combatOwner(second)?.core?.combat?.active?.result, { timeout: 2_000, interval: 1 }).toBe(2);
      await expect.poll(() => combatPlayers(second)?.players[0]?.character?.combat, { timeout: 2_000, interval: 1 }).toMatchObject({ move: 2, phase: 2, result: 1 });
      const drawing = combatPlayers(second)?.players[0]?.character?.combat;
      expect(Object.keys(drawing ?? {}).sort()).toEqual(['$typeName', 'durationMs', 'elapsedMs', 'id', 'move', 'phase', 'result', 'role']);
      expect([combatOwner(browser.observation)?.actor?.worldX, combatOwner(second)?.actor?.worldX]).toEqual(positions);
      expect(browser.session.owner()?.core.combat?.active?.id).toBe(Number(combatOwner(second)?.core?.combat?.active?.id));
      expect(combatPlayers(second)?.players[0]?.character?.x).toBeCloseTo((positions[0] ?? 0) / state(second).place.width, 6);
      expect(second.bytes.every((bytes) => bytes.length <= 4096)).toBe(true);
    } finally { await browser.close(); }
  });

  it('refuses a nonexistent explicit target instead of inventing solo practice', async () => {
    const peer = await publicOpen(production);
    await commonArea(production, peer);
    const before = combatOwner(peer);
    expect(await combatSubmit(peer, { body: { case: 'combatUse', value: { slot: 1, targetId: BigInt(Number.MAX_SAFE_INTEGER) } } })).toMatchObject({ status: 2, refusal: 2 });
    expect(combatOwner(peer)?.core?.combat?.active).toBeUndefined();
    expect(combatOwner(peer)?.inventory).toEqual(before?.inventory);
    expect(combatOwner(peer)?.actor).toEqual(before?.actor);
  });

  it('refuses a roster-visible private player without creating a peer or a fabricated practice exchange', async () => {
    const first = await publicOpen(production);
    const second = await publicOpen(production);
    await through(production, first, 'toiletDoor', 'toilet');
    await useTarget(production, first, 'wardrobe');
    await useTarget(production, first, 'kimono');
    const generation = combatOwner(second)?.generation;
    assert(generation !== undefined);
    second.socket.send(toBinary(ClientFrameSchema, create(ClientFrameSchema, { version: 2,
      payload: { case: 'profile', value: { generation, name: 'Private neighbor' } } })));
    expect(await intent(second, { selectSlot: { slot: 0 } }, 1)).toMatchObject({ status: 1 });
    first.socket.send(toBinary(ClientFrameSchema, create(ClientFrameSchema, { version: 2,
      payload: { case: 'rosterRequest', value: { generation: combatOwner(first)?.generation, requestId: 1n } } })));
    await expect.poll(() => combatFrames(first).flatMap(({ payload }) => payload.case === 'roster' ? payload.value.players : [])
      .find(({ name }) => name === 'Private neighbor')?.id, { timeout: 2_000, interval: 1 }).toBeDefined();
    const target = combatFrames(first).flatMap(({ payload }) => payload.case === 'roster' ? payload.value.players : [])
      .find(({ name }) => name === 'Private neighbor')?.id;
    assert(target !== undefined);
    const before = [first, second].map((peer) => combatOwner(peer)?.inventory);
    expect(await combatSubmit(first, { body: { case: 'combatUse', value: { slot: 1, targetId: target } } })).toMatchObject({ status: 2, refusal: 2 });
    expect([first, second].map((peer) => combatOwner(peer)?.core?.combat?.active)).toEqual([undefined, undefined]);
    expect([first, second].map((peer) => combatOwner(peer)?.inventory)).toEqual(before);
    expect(snapshot(first)?.players ?? []).toEqual([]);
    expect(snapshot(second)?.players ?? []).toEqual([]);
  });

  it('refuses combat during a real school question without changing answers or credits', async () => {
    const peer = await domainOpen(production, { profile: { homeStop: 'avlabari' }, soloTimeMs: 860_000 });
    await through(production, peer, 'toiletDoor', 'toilet');
    await useTarget(production, peer, 'wardrobe');
    await useTarget(production, peer, 'schoolUniform');
    expect(combatOwner(peer)?.actor).toMatchObject({ outfit: 3, kimonoOn: false });
    await through(production, peer, 'leftDoor', 'bedroom');
    for (const room of ['hall', 'kitchen', 'corridor']) await through(production, peer, 'door', room);
    await approach(production, peer, 'door');
    const floor = state(peer).profile.floor;
    if (!state(peer).place.lift?.doorsOpen || state(peer).place.lift?.currentFloor !== floor) {
      expect(await intent(peer, { useTarget: { targetId: 'door' } }, 1)).toMatchObject({ status: 1 });
      for (let elapsed = 0; elapsed < 6_000 && (!state(peer).place.lift?.doorsOpen || state(peer).place.lift?.currentFloor !== floor); elapsed += 250) {
        await tick(production, [peer], 250);
      }
    }
    expect(state(peer).place.lift).toMatchObject({ doorsOpen: true, currentFloor: floor });
    await through(production, peer, 'door', 'lift');
    await tick(production, [peer], floor * 1_000 + 500);
    await expect.poll(() => state(peer).place.room, { timeout: 2_000, interval: 1 }).toBe('ground');
    await through(production, peer, 'leftDoor', 'street');
    await through(production, peer, 'school', 'school98');
    await approach(production, peer, 'classroomA');
    expect(await domainIntent(peer, { schoolUseTarget: { expectedRevision: schoolOf(peer)?.revision, targetId: 'classroomA' } })).toMatchObject({ status: 1 });
    await tick(production, [peer], 500);
    await expect.poll(() => state(peer).place.room, { timeout: 2_000, interval: 1 }).toBe('school98A');
    await approach(production, peer, 'teacher');
    expect(await domainIntent(peer, { schoolUseTarget: { expectedRevision: schoolOf(peer)?.revision, targetId: 'teacher' } })).toMatchObject({ status: 1 });
    const lesson = schoolOf(peer);
    expect(lesson?.phase).toBe(2);
    expect(await combatSubmit(peer, { body: { case: 'combatUse', value: { slot: 1 } } })).toMatchObject({ status: 2, refusal: 4 });
    expect(schoolOf(peer)).toEqual(lesson);
  });

  it('cancels a cabin demonstration at automatic arrival without delaying the captured lift journey', async () => {
    const peer = await publicOpen(production);
    await commonArea(production, peer);
    await useTarget(production, peer, 'door');
    await tick(production, [peer], 500);
    await expect.poll(() => state(peer).place.room, { timeout: 2_000, interval: 1 }).toBe('lift');
    const trip = state(peer).place.lift?.trip;
    await tick(production, [peer], 800);
    expect(await combatSubmit(peer, { body: { case: 'combatUse', value: { slot: 1 } } })).toMatchObject({ status: 1 });
    await tick(production, [peer], 700);
    await expect.poll(() => state(peer).place.room, { timeout: 2_000, interval: 1 }).toBe('corridor');
    expect(state(peer).place.lift?.trip).toBe(trip);
    expect(combatOwner(peer)?.core?.combat?.active?.result).not.toBe(1);
    expect(combatFrames(peer).some(({ payload }) => payload.case === 'ownerSnapshot' && payload.value.core?.combat?.active?.result === 6)).toBe(true);
  });

  it('refuses combat during lift boarding without replacing or delaying the transition', async () => {
    const peer = await publicOpen(production);
    await commonArea(production, peer);
    await useTarget(production, peer, 'door');
    const transition = state(peer).core.transition;
    expect(transition?.target).toBe('door');
    expect(await combatSubmit(peer, { body: { case: 'combatUse', value: { slot: 1 } } })).toMatchObject({ status: 2, refusal: 4 });
    expect(state(peer).core.transition).toEqual(transition);
    await tick(production, [peer], 500);
    await expect.poll(() => state(peer).place.room, { timeout: 2_000, interval: 1 }).toBe('lift');
  });

  it('demonstrates in a real wardrobe kimono after it replaces the school uniform', async () => {
    const peer = await publicOpen(production);
    await through(production, peer, 'toiletDoor', 'toilet');
    await useTarget(production, peer, 'wardrobe');
    await useTarget(production, peer, 'schoolUniform');
    expect(combatOwner(peer)?.actor).toMatchObject({ outfit: 3, kimonoOn: false });
    await tick(production, [peer], 1_000);
    await useTarget(production, peer, 'kimono');
    expect(combatOwner(peer)?.actor?.kimonoOn).toBe(true);
    expect(combatOwner(peer)?.actor?.outfit).toBeUndefined();
    const inventory = combatOwner(peer)?.inventory;
    expect(await combatSubmit(peer, { body: { case: 'combatUse', value: { slot: 1 } } })).toMatchObject({ status: 1 });
    expect(combatOwner(peer)?.core?.combat?.active).toMatchObject({ role: 1, move: 1, phase: 1 });
    expect(combatOwner(peer)?.inventory).toEqual(inventory);
  });

  it('refuses a real school uniform attacker without starting an exchange or changing either owner', async () => {
    const [fighter, pupil] = await uniformStreetPair();
    const before = [fighter, pupil].map((peer) => combatOwner(peer));
    expect(await combatSubmit(pupil, { body: { case: 'combatUse', value: { slot: 1, targetId: BigInt(onlyPeer(pupil).id) } } })).toMatchObject({ status: 2, refusal: 8 });
    expect(await combatSubmit(pupil, { body: { case: 'combatUse', value: { slot: 1 } } })).toMatchObject({ status: 2, refusal: 8 });
    expect([fighter, pupil].map((peer) => combatOwner(peer)?.core?.combat?.active)).toEqual([undefined, undefined]);
    expect([fighter, pupil].map((peer) => combatOwner(peer)?.actor)).toEqual(before.map((owner) => owner?.actor));
    expect([fighter, pupil].map((peer) => combatOwner(peer)?.inventory)).toEqual(before.map((owner) => owner?.inventory));
    expect(combatPlayers(fighter)?.players[0]?.character?.combat).toBeUndefined();
  });

  it('refuses a kimono attack on a real school uniform recipient without changing either owner', async () => {
    const [fighter, pupil] = await uniformStreetPair();
    const before = [fighter, pupil].map((peer) => combatOwner(peer));
    expect(await combatSubmit(fighter, { body: { case: 'combatUse', value: { slot: 1, targetId: BigInt(onlyPeer(fighter).id) } } })).toMatchObject({ status: 2, refusal: 8 });
    expect([fighter, pupil].map((peer) => combatOwner(peer)?.core?.combat?.active)).toEqual([undefined, undefined]);
    expect([fighter, pupil].map((peer) => combatOwner(peer)?.actor)).toEqual(before.map((owner) => owner?.actor));
    expect(combatPlayers(pupil)?.players[0]?.character?.combat).toBeUndefined();
  });

  it('refuses a wardrobe outfit change during a kimono windup and keeps the exchange', async () => {
    const peer = await publicOpen(production);
    await through(production, peer, 'toiletDoor', 'toilet');
    await useTarget(production, peer, 'wardrobe');
    await useTarget(production, peer, 'kimono');
    await approach(production, peer, 'schoolUniform');
    expect(await combatSubmit(peer, { body: { case: 'combatUse', value: { slot: 1 } } })).toMatchObject({ status: 1 });
    const exchange = combatOwner(peer)?.core?.combat?.active;
    expect(exchange).toMatchObject({ role: 1, phase: 1 });
    expect(await intent(peer, { useTarget: { targetId: 'schoolUniform' } }, 1)).toMatchObject({ status: 2, refusal: 4 });
    expect(combatOwner(peer)?.actor?.kimonoOn).toBe(true);
    expect(combatOwner(peer)?.actor?.outfit).toBeUndefined();
    expect(combatOwner(peer)?.core?.combat?.active?.id).toBe(exchange?.id);
    await production.advance(900);
    await expect.poll(() => combatOwner(peer)?.core?.combat?.active, { timeout: 2_000, interval: 1 }).toMatchObject({ id: exchange?.id, phase: 2, result: 7 });
  });

  it('refuses an immediate re-attack on the same target and lets the target move first', async () => {
    // Regression: TECH-173 B1, an attacker re-engaged the same target at 1950 ms and froze it indefinitely.
    const [first, second] = await combatPair(production);
    const target = BigInt(onlyPeer(first).id);
    expect(await combatSubmit(first, { body: { case: 'combatUse', value: { slot: 1, targetId: target } } })).toMatchObject({ status: 1 });
    const settled = combatOwner(first)?.core?.combat?.active?.id;
    await production.advance(400);
    expect(await combatSubmit(second, { body: { case: 'combatUse', value: { slot: 2, targetId: BigInt(onlyPeer(second).id) } } })).toMatchObject({ status: 1 });
    await production.advance(1550);
    expect(await combatSubmit(first, { body: { case: 'combatUse', value: { slot: 1, targetId: target } } })).toMatchObject({ status: 2, refusal: 4 });
    expect(combatOwner(first)?.core?.combat?.active).toBeUndefined();
    await expect.poll(() => combatOwner(second)?.core?.combat?.active, { timeout: 2_000, interval: 1 }).toBeUndefined();
    expect(combatFrames(second).some(({ payload }) => payload.case === 'ownerSnapshot' &&
      payload.value.core?.combat?.active !== undefined && payload.value.core.combat.active.id !== settled)).toBe(false);
    const x = state(second).actor.worldX;
    expect(await intent(second, { move: { direction: 1 } }, 1)).toMatchObject({ status: 1 });
    await production.advance(200);
    expect(await intent(second, { move: { direction: 0 } }, 1)).toMatchObject({ status: 1 });
    expect(state(second).actor.worldX).toBeGreaterThan(x);
  });

  it('refuses a second attacker on a just-released target and lets the target move first', async () => {
    // Regression: TECH-173 B1, two attackers taking turns froze one target indefinitely.
    const [first, second] = await combatPair(production);
    const target = BigInt(onlyPeer(first).id);
    const attacker = BigInt(onlyPeer(second).id);
    const third = await publicOpen(production);
    await commonArea(production, third);
    await through(production, third, 'leftDoor', 'street');
    await walk(production, third, { x: state(second).actor.worldX, reach: 1 });
    await expect.poll(() => combatPlayers(third)?.players.map(({ id }) => id), { timeout: 2_000, interval: 1 }).toContain(target);
    expect(await combatSubmit(first, { body: { case: 'combatUse', value: { slot: 1, targetId: target } } })).toMatchObject({ status: 1 });
    const settled = combatOwner(first)?.core?.combat?.active?.id;
    await production.advance(400);
    expect(await combatSubmit(second, { body: { case: 'combatUse', value: { slot: 2, targetId: attacker } } })).toMatchObject({ status: 1 });
    await production.advance(1550);
    expect(await combatSubmit(third, { body: { case: 'combatUse', value: { slot: 1, targetId: target } } })).toMatchObject({ status: 2, refusal: 4 });
    expect(combatOwner(third)?.core?.combat?.active).toBeUndefined();
    await expect.poll(() => combatOwner(second)?.core?.combat?.active, { timeout: 2_000, interval: 1 }).toBeUndefined();
    expect(combatFrames(second).some(({ payload }) => payload.case === 'ownerSnapshot' &&
      payload.value.core?.combat?.active !== undefined && payload.value.core.combat.active.id !== settled)).toBe(false);
    const x = state(second).actor.worldX;
    expect(await intent(second, { move: { direction: 1 } }, 1)).toMatchObject({ status: 1 });
    await production.advance(200);
    expect(await intent(second, { move: { direction: 0 } }, 1)).toMatchObject({ status: 1 });
    expect(state(second).actor.worldX).toBeGreaterThan(x);
  });

  it('refuses an attack on a partner behind and accepts it after the attacker turns to it', async () => {
    const [first, second] = await combatPair(production);
    const target = BigInt(onlyPeer(first).id);
    await walk(production, first, { x: state(second).actor.worldX + 40, reach: 5 });
    expect(await combatSubmit(first, { body: { case: 'combatUse', value: { slot: 1, targetId: target } } }), 'an attack on the partner behind')
      .toMatchObject({ status: 2, refusal: 3 });
    expect([first, second].map((peer) => combatOwner(peer)?.core?.combat?.active), 'no exchange starts').toEqual([undefined, undefined]);
    await walk(production, first, { x: state(first).actor.worldX - 5, reach: 2 });
    expect(Math.abs(state(first).actor.worldX - state(second).actor.worldX), 'the partner is still within reach').toBeLessThan(75);
    expect(await combatSubmit(first, { body: { case: 'combatUse', value: { slot: 1, targetId: target } } }), 'the attack after the turn')
      .toMatchObject({ status: 1 });
  });

  it('shares the side a player last walked to with its partner', async () => {
    const [first, second] = await combatPair(production);
    await walk(production, first, { x: state(second).actor.worldX + 40, reach: 5 });
    await expect.poll(() => combatPlayers(second)?.players[0]?.character?.facing, { timeout: 2_000, interval: 1 }).toBe(Facing.RIGHT);
    await walk(production, first, { x: state(first).actor.worldX - 5, reach: 2 });
    await expect.poll(() => combatPlayers(second)?.players[0]?.character?.facing, { timeout: 2_000, interval: 1 }).toBe(Facing.LEFT);
  });

  async function facingPairApart(distance: number): Promise<readonly [Peer, Peer]> {
    const [first, second] = await combatPair(production);
    const partnerX = state(second).actor.worldX;
    await walk(production, first, { x: partnerX + distance + 60, reach: 1 });
    await walk(production, first, { x: partnerX + distance, reach: 1 });
    return [first, second];
  }

  it('accepts an attack on a facing partner chest to chest and resolves one exchange for both', async () => {
    const [first, second] = await facingPairApart(120);
    const positions = [first, second].map((peer) => state(peer).actor.worldX);
    expect(await combatSubmit(first, { body: { case: 'combatUse', value: { slot: 1, targetId: BigInt(onlyPeer(first).id) } } }), 'the attack chest to chest')
      .toMatchObject({ status: 1 });
    const id = combatOwner(first)?.core?.combat?.active?.id;
    await expect.poll(() => combatOwner(second)?.core?.combat?.active, { timeout: 2_000, interval: 1 })
      .toMatchObject({ id, role: 2, opponentId: BigInt(onlyPeer(second).id) });
    await production.advance(1350);
    await expect.poll(() => [first, second].map((peer) => combatOwner(peer)?.core?.combat?.active?.result), { timeout: 2_000, interval: 1 }).toEqual([1, 2]);
    expect([first, second].map((peer) => state(peer).actor.worldX), 'both stay at their places').toEqual(positions);
  });

  it('refuses a facing partner just beyond reach without touching it and accepts it one step nearer', async () => {
    const [first, second] = await facingPairApart(152);
    const target = BigInt(onlyPeer(first).id);
    const partner = combatOwner(second)?.actor;
    expect(await combatSubmit(first, { body: { case: 'combatUse', value: { slot: 1, targetId: target } } }), 'the attack just beyond reach')
      .toMatchObject({ status: 2, refusal: 3 });
    expect([first, second].map((peer) => combatOwner(peer)?.core?.combat?.active), 'no exchange starts').toEqual([undefined, undefined]);
    expect(combatOwner(second)?.actor, 'the partner stays untouched').toEqual(partner);
    await walk(production, first, { x: state(second).actor.worldX + 147, reach: 1 });
    expect(Math.abs(state(first).actor.worldX - state(second).actor.worldX), 'one step nearer').toBeLessThan(150);
    expect(await combatSubmit(first, { body: { case: 'combatUse', value: { slot: 1, targetId: target } } }), 'the attack one step nearer')
      .toMatchObject({ status: 1 });
  });

  it('refuses a partner chest to chest behind and accepts it after the attacker turns to it', async () => {
    const [first, second] = await combatPair(production);
    const target = BigInt(onlyPeer(first).id);
    await walk(production, first, { x: state(second).actor.worldX + 120, reach: 1 });
    expect(await combatSubmit(first, { body: { case: 'combatUse', value: { slot: 1, targetId: target } } }), 'the attack on the partner behind')
      .toMatchObject({ status: 2, refusal: 3 });
    expect([first, second].map((peer) => combatOwner(peer)?.core?.combat?.active), 'no exchange starts').toEqual([undefined, undefined]);
    await walk(production, first, { x: state(first).actor.worldX - 5, reach: 1 });
    expect(await combatSubmit(first, { body: { case: 'combatUse', value: { slot: 1, targetId: target } } }), 'the attack after the turn')
      .toMatchObject({ status: 1 });
  });

  async function unansweredTakedown(move: number, distance: number): Promise<void> {
    const [first, second] = await facingPairApart(distance);
    expect(await combatSubmit(first, { body: { case: 'combatSelect', value: { slot: 1, move } } })).toMatchObject({ status: 1 });
    const positions = [first, second].map((peer) => state(peer).actor.worldX);
    expect(await combatSubmit(first, { body: { case: 'combatUse', value: { slot: 1, targetId: BigInt(onlyPeer(first).id) } } }), 'the attack')
      .toMatchObject({ status: 1 });
    await production.advance(1350);
    await expect.poll(() => [first, second].map((peer) => combatOwner(peer)?.core?.combat?.active?.result), { timeout: 2_000, interval: 1 }).toEqual([1, 2]);
    await expect.poll(() => combatPlayers(second)?.players[0]?.character?.combat, { timeout: 2_000, interval: 1 }).toMatchObject({ move, result: 1 });
    await production.advance(600);
    await expect.poll(() => [first, second].map((peer) => combatOwner(peer)?.core?.combat?.active), { timeout: 2_000, interval: 1 }).toEqual([undefined, undefined]);
    expect([first, second].map((peer) => state(peer).actor.worldX), 'both stand at their own places').toEqual(positions);
  }

  it('an unanswered single-leg from chest to chest puts the partner down and both keep their places', async () => {
    await unansweredTakedown(2, 120);
  });

  it('an unanswered single-leg from one short step puts the partner down and both keep their places', async () => {
    await unansweredTakedown(2, 147);
  });

  it('an unanswered double-leg from chest to chest puts the partner down and both keep their places', async () => {
    await unansweredTakedown(1, 120);
  });

  it('an unanswered body-lock from one short step puts the partner down and both keep their places', async () => {
    await unansweredTakedown(3, 147);
  });

  async function answeredAttack(params: { attack: number; defense: number; distance: number }): Promise<void> {
    const [first, second] = await facingPairApart(params.distance);
    expect(await combatSubmit(first, { body: { case: 'combatSelect', value: { slot: 1, move: params.attack } } })).toMatchObject({ status: 1 });
    expect(await combatSubmit(second, { body: { case: 'combatSelect', value: { slot: 2, move: params.defense } } })).toMatchObject({ status: 1 });
    expect(await combatSubmit(first, { body: { case: 'combatUse', value: { slot: 1, targetId: BigInt(onlyPeer(first).id) } } }), 'the attack')
      .toMatchObject({ status: 1 });
    await production.advance(400);
    expect(await combatSubmit(second, { body: { case: 'combatUse', value: { slot: 2, targetId: BigInt(onlyPeer(second).id) } } }), 'the defense')
      .toMatchObject({ status: 1 });
    await production.advance(500);
    await expect.poll(() => [first, second].map((peer) => combatOwner(peer)?.core?.combat?.active?.result), { timeout: 2_000, interval: 1 }).toEqual([3, 3]);
  }

  it('a sprawl answers a double-leg from chest to chest', async () => {
    await answeredAttack({ attack: 1, defense: 4, distance: 120 });
  });

  it('a hip escape answers a single-leg from chest to chest', async () => {
    await answeredAttack({ attack: 2, defense: 6, distance: 120 });
  });

  it('a frame answers a body-lock from one short step', async () => {
    await answeredAttack({ attack: 3, defense: 5, distance: 147 });
  });

  type Fighter = Readonly<{ peer: Peer; id: bigint }>;
  const DOWN = 1;
  const GUARD = 2;
  const SIDE_CONTROL = 3;
  const MOUNT = 4;

  async function fighters(): Promise<readonly [Fighter, Fighter]> {
    const [first, second] = await combatPair(production);
    return [{ peer: first, id: BigInt(onlyPeer(second).id) }, { peer: second, id: BigInt(onlyPeer(first).id) }];
  }

  function holdOf({ peer }: Fighter) {
    const hold = combatOwner(peer)?.core?.combat?.hold;
    return hold === undefined ? undefined : { id: hold.id, partnerId: hold.partnerId, position: hold.position, top: hold.top, attack: hold.attack, defense: hold.defense };
  }

  function select({ peer }: Fighter, slot: number, move: number) {
    return combatSubmit(peer, { body: { case: 'combatSelect', value: { slot, move } } });
  }

  function use({ peer }: Fighter, slot: number, target: Fighter) {
    return combatSubmit(peer, { body: { case: 'combatUse', value: { slot, targetId: target.id } } });
  }

  async function settle(params: { attacker: Fighter; partner: Fighter; defend?: boolean; results: readonly [number, number] }): Promise<bigint | undefined> {
    const { attacker, partner } = params;
    expect(await use(attacker, 1, partner), 'the attack').toMatchObject({ status: 1 });
    const id = combatOwner(attacker.peer)?.core?.combat?.active?.id;
    if (params.defend === true) {
      await production.advance(400);
      expect(await use(partner, 2, attacker), 'the defense').toMatchObject({ status: 1 });
      await production.advance(500);
    } else {
      await production.advance(900);
    }
    await expect.poll(() => [attacker, partner].map(({ peer }) => combatOwner(peer)?.core?.combat?.active?.result), { timeout: 2_000, interval: 1 })
      .toEqual(params.results);
    await production.advance(1050);
    await expect.poll(() => [attacker, partner].map(({ peer }) => combatOwner(peer)?.core?.combat?.active), { timeout: 2_000, interval: 1 })
      .toEqual([undefined, undefined]);
    return id;
  }

  async function heldIn(pair: readonly [Fighter, Fighter], expected: readonly [Partial<NonNullable<ReturnType<typeof holdOf>>>, Partial<NonNullable<ReturnType<typeof holdOf>>>]): Promise<void> {
    await expect.poll(() => pair.map(holdOf), { timeout: 2_000, interval: 1 })
      .toEqual(expected.map((hold) => expect.objectContaining(hold)));
  }

  async function released(pair: readonly Fighter[]): Promise<void> {
    await expect.poll(() => pair.map(holdOf), { timeout: 2_000, interval: 1 }).toEqual(pair.map(() => undefined));
  }

  it('a won takedown keeps the winner on top of the partner in opponent down with the first moves of their lists selected', async () => {
    const [top, bottom] = await fighters();
    expect(await select(top, 1, 2), 'the standing single-leg').toMatchObject({ status: 1 });
    expect(await select(bottom, 2, 5), 'the standing frame').toMatchObject({ status: 1 });
    const places = [top, bottom].map(({ peer }) => state(peer).actor.worldX);
    const id = await settle({ attacker: top, partner: bottom, results: [1, 2] });
    expect(id).toBeGreaterThan(0n);
    await expect.poll(() => [top, bottom].map(holdOf), { timeout: 2_000, interval: 1 }).toEqual([
      { id, partnerId: bottom.id, position: DOWN, top: true, attack: 7, defense: undefined },
      { id, partnerId: top.id, position: DOWN, top: false, attack: undefined, defense: 6 },
    ]);
    expect([top, bottom].map(({ peer }) => [combatOwner(peer)?.core?.combat?.attack, combatOwner(peer)?.core?.combat?.defense]), 'the standing choices stay')
      .toEqual([[2, 4], [1, 5]]);
    expect([top, bottom].map(({ peer }) => state(peer).actor.worldX), 'both keep their world places').toEqual(places);
  });

  it('takes the default chain from opponent down through guard, side control and mount to a submission', async () => {
    const [top, bottom] = await fighters();
    expect(await select(top, 1, 2), 'the standing single-leg').toMatchObject({ status: 1 });
    const places = [top, bottom].map(({ peer }) => state(peer).actor.worldX);
    const id = await settle({ attacker: top, partner: bottom, results: [1, 2] });
    await heldIn([top, bottom], [{ id, position: DOWN, top: true }, { id, position: DOWN, top: false }]);
    await settle({ attacker: top, partner: bottom, results: [1, 2] });
    await heldIn([top, bottom], [{ id, position: GUARD, top: true, attack: 8, defense: 19 }, { id, position: GUARD, top: false, attack: 11, defense: 18 }]);
    await settle({ attacker: top, partner: bottom, results: [1, 2] });
    await heldIn([top, bottom], [{ id, position: SIDE_CONTROL, top: true, attack: 14, defense: undefined }, { id, position: SIDE_CONTROL, top: false, attack: undefined, defense: 21 }]);
    expect(await select(top, 1, 15), 'the kimura of side control').toMatchObject({ status: 1 });
    expect(holdOf(top)?.attack).toBe(15);
    expect(await select(top, 1, 11), 'an armbar is no side-control move').toMatchObject({ status: 2, refusal: 8 });
    expect(holdOf(top)?.attack).toBe(15);
    expect(await select(top, 1, 9), 'the mount of side control').toMatchObject({ status: 1 });
    await settle({ attacker: top, partner: bottom, results: [1, 2] });
    await heldIn([top, bottom], [{ id, position: MOUNT, top: true, attack: 14, defense: undefined }, { id, position: MOUNT, top: false, attack: undefined, defense: 21 }]);
    expect(await select(top, 1, 9), 'mount offers only submissions').toMatchObject({ status: 2, refusal: 8 });
    expect(await select(top, 1, 16), 'the cross-collar choke of mount').toMatchObject({ status: 1 });
    expect(await select(top, 1, 14), 'back to the americana').toMatchObject({ status: 1 });
    await settle({ attacker: top, partner: bottom, results: [1, 2] });
    await released([top, bottom]);
    expect([top, bottom].map(({ peer }) => [combatOwner(peer)?.core?.combat?.attack, combatOwner(peer)?.core?.combat?.defense]), 'the standing lists return with the standing choices')
      .toEqual([[2, 4], [1, 4]]);
    expect([top, bottom].map(({ peer }) => state(peer).actor.worldX), 'both stand at their own places').toEqual(places);
  });

  it('lets the bottom fighter in guard submit with an armbar and sweep to mount with a scissor sweep', async () => {
    const [top, bottom] = await fighters();
    await settle({ attacker: top, partner: bottom, results: [1, 2] });
    await settle({ attacker: top, partner: bottom, results: [1, 2] });
    await heldIn([top, bottom], [{ position: GUARD, top: true }, { position: GUARD, top: false, attack: 11 }]);
    await settle({ attacker: bottom, partner: top, results: [1, 2] });
    await released([top, bottom]);
    await production.advance(1_000);
    await settle({ attacker: top, partner: bottom, results: [1, 2] });
    await settle({ attacker: top, partner: bottom, results: [1, 2] });
    await heldIn([top, bottom], [{ position: GUARD, top: true }, { position: GUARD, top: false }]);
    expect(await select(bottom, 1, 13), 'the scissor sweep').toMatchObject({ status: 1 });
    await settle({ attacker: bottom, partner: top, results: [1, 2] });
    await heldIn([bottom, top], [{ position: MOUNT, top: true, attack: 14 }, { position: MOUNT, top: false, defense: 21 }]);
  });

  it('stops attacks in every position with the effect of the matching defense', async () => {
    const [top, bottom] = await fighters();
    await settle({ attacker: top, partner: bottom, results: [1, 2] });
    await settle({ attacker: top, partner: bottom, defend: true, results: [4, 4] });
    await heldIn([top, bottom], [{ position: DOWN, top: true }, { position: DOWN, top: false }]);
    expect(await select(top, 1, 8), 'the knee-cut pass').toMatchObject({ status: 1 });
    expect(await select(bottom, 2, 18), 'the knee shield').toMatchObject({ status: 1 });
    await settle({ attacker: top, partner: bottom, defend: true, results: [3, 3] });
    await heldIn([top, bottom], [{ position: GUARD, top: true }, { position: GUARD, top: false }]);
    await settle({ attacker: bottom, partner: top, defend: true, results: [3, 3] });
    await heldIn([top, bottom], [{ position: GUARD, top: true }, { position: GUARD, top: false }]);
    await settle({ attacker: top, partner: bottom, results: [1, 2] });
    await heldIn([top, bottom], [{ position: SIDE_CONTROL, top: true }, { position: SIDE_CONTROL, top: false }]);
    expect(await select(top, 1, 9), 'the mount').toMatchObject({ status: 1 });
    await settle({ attacker: top, partner: bottom, results: [1, 2] });
    expect(await select(top, 1, 16), 'the cross-collar choke').toMatchObject({ status: 1 });
    expect(await select(bottom, 2, 22), 'the bridge').toMatchObject({ status: 1 });
    await settle({ attacker: top, partner: bottom, defend: true, results: [3, 3] });
    await heldIn([bottom, top], [{ position: GUARD, top: true }, { position: GUARD, top: false }]);
    await production.advance(5_000);
    await released([top, bottom]);
    await production.advance(1_000);
    await settle({ attacker: top, partner: bottom, results: [1, 2] });
    await heldIn([top, bottom], [{ position: DOWN, top: true }, { position: DOWN, top: false }]);
    expect(await select(bottom, 2, 17), 'the technical stand-up').toMatchObject({ status: 1 });
    await settle({ attacker: top, partner: bottom, defend: true, results: [3, 3] });
    await released([top, bottom]);
  });

  it('refuses moves outside the lists of opponent down and changes nothing', async () => {
    const [top, bottom] = await fighters();
    expect(await select(top, 1, 2), 'the standing single-leg').toMatchObject({ status: 1 });
    await settle({ attacker: top, partner: bottom, results: [1, 2] });
    await heldIn([top, bottom], [{ position: DOWN, top: true }, { position: DOWN, top: false }]);
    const before = [top, bottom].map(({ peer }) => combatOwner(peer)?.core?.combat);
    expect(await use(bottom, 1, top), 'an attack from an empty list').toMatchObject({ status: 2, refusal: 8 });
    expect(await use(top, 2, bottom), 'a top defense with no incoming attack').toMatchObject({ status: 2, refusal: 8 });
    expect(await use(bottom, 2, top), 'a bottom defense with no incoming attack').toMatchObject({ status: 2, refusal: 8 });
    expect(await select(top, 1, 11), 'an armbar is no move of opponent down').toMatchObject({ status: 2, refusal: 8 });
    expect(await select(top, 1, 1), 'a standing takedown on the ground').toMatchObject({ status: 2, refusal: 8 });
    expect(await select(bottom, 1, 7), 'the bottom has no attack in opponent down').toMatchObject({ status: 2, refusal: 8 });
    expect(await select(bottom, 2, 4), 'a sprawl is no ground defense').toMatchObject({ status: 2, refusal: 8 });
    expect([top, bottom].map(({ peer }) => combatOwner(peer)?.core?.combat), 'nothing changes').toEqual(before);
    expect(await select(top, 1, 9), 'the mount of opponent down').toMatchObject({ status: 1 });
    expect(await select(bottom, 2, 17), 'the technical stand-up of opponent down').toMatchObject({ status: 1 });
    expect([holdOf(top)?.attack, holdOf(bottom)?.defense], 'the ground choices').toEqual([9, 17]);
    expect([top, bottom].map(({ peer }) => [combatOwner(peer)?.core?.combat?.attack, combatOwner(peer)?.core?.combat?.defense]), 'the standing choices stay')
      .toEqual([[2, 4], [1, 4]]);
  });

  it('keeps a pair in a position busy for every other action and every other player, and shows peers only the pair, position and side', async () => {
    const [top, bottom] = await fighters();
    const third = await publicOpen(production);
    await commonArea(production, third);
    await through(production, third, 'leftDoor', 'street');
    await walk(production, third, { x: state(top.peer).actor.worldX, reach: 1 });
    await expect.poll(() => combatPlayers(third)?.players.map(({ id }) => id).sort(), { timeout: 2_000, interval: 1 }).toEqual([top.id, bottom.id].sort());
    await expect.poll(() => combatPlayers(top.peer)?.players.length, { timeout: 2_000, interval: 1 }).toBe(2);
    const thirdID = combatPlayers(top.peer)?.players.map(({ id }) => id).find((id) => id !== bottom.id);
    assert(thirdID !== undefined);
    const id = await settle({ attacker: top, partner: bottom, results: [1, 2] });
    await heldIn([top, bottom], [{ position: DOWN, top: true }, { position: DOWN, top: false }]);
    const shown = (observer: Peer, player: bigint) => combatPlayers(observer)?.players.find((each) => each.id === player)?.character;
    await expect.poll(() => [shown(third, top.id), shown(third, bottom.id), shown(bottom.peer, top.id), shown(top.peer, bottom.id)]
      .map((character) => character?.combatHold === undefined ? undefined : { busy: character.busy, id: character.combatHold.id, position: character.combatHold.position, top: character.combatHold.top }),
    { timeout: 2_000, interval: 1 }).toEqual([
      { busy: true, id, position: DOWN, top: true }, { busy: true, id, position: DOWN, top: false },
      { busy: true, id, position: DOWN, top: true }, { busy: true, id, position: DOWN, top: false },
    ]);
    expect(Object.keys(shown(third, bottom.id)?.combatHold ?? {}).sort(), 'no partner and no choices').toEqual(['$typeName', 'id', 'position', 'top']);
    const places = [top, bottom].map(({ peer }) => state(peer).actor.worldX);
    expect(await intent(top.peer, { move: { direction: 1 } }, 1), 'a walk of the top').toMatchObject({ status: 2, refusal: 4 });
    expect(await intent(bottom.peer, { jump: {} }, 1), 'a jump of the bottom').toMatchObject({ status: 2, refusal: 4 });
    await production.advance(200);
    expect([top, bottom].map(({ peer }) => state(peer).actor.worldX), 'nobody walks').toEqual(places);
    expect(await combatSubmit(third, { body: { case: 'combatUse', value: { slot: 1, targetId: top.id } } }), 'a third attack on the top').toMatchObject({ status: 2, refusal: 4 });
    expect(await combatSubmit(third, { body: { case: 'combatUse', value: { slot: 1, targetId: bottom.id } } }), 'a third attack on the bottom').toMatchObject({ status: 2, refusal: 4 });
    expect(await combatSubmit(top.peer, { body: { case: 'combatUse', value: { slot: 1, targetId: thirdID } } }), 'an attack on someone else than the partner').toMatchObject({ status: 2, refusal: 2 });
    expect(combatOwner(third)?.core?.combat?.active).toBeUndefined();
    await heldIn([top, bottom], [{ id, position: DOWN, top: true }, { id, position: DOWN, top: false }]);
  });

  it('ends a position with no winner after five quiet seconds', async () => {
    const [top, bottom] = await fighters();
    const places = [top, bottom].map(({ peer }) => state(peer).actor.worldX);
    await settle({ attacker: top, partner: bottom, results: [1, 2] });
    await heldIn([top, bottom], [{ position: DOWN, top: true }, { position: DOWN, top: false }]);
    await production.advance(4_900);
    await expect.poll(() => combatOwner(top.peer)?.core?.combat?.hold?.idleMs, { timeout: 2_000, interval: 1 }).toBeGreaterThanOrEqual(4_000);
    expect([top, bottom].map((fighter) => holdOf(fighter)?.position), 'still held before five seconds').toEqual([DOWN, DOWN]);
    await production.advance(100);
    await released([top, bottom]);
    expect([top, bottom].map(({ peer }) => combatOwner(peer)?.core?.combat?.active), 'no new exchange and no winner').toEqual([undefined, undefined]);
    expect([top, bottom].map(({ peer }) => state(peer).actor.worldX), 'both stand at their own places').toEqual(places);
  });

  it('ends a position at once for both fighters when either one pauses or disconnects', async () => {
    const [top, bottom] = await fighters();
    await settle({ attacker: top, partner: bottom, results: [1, 2] });
    await heldIn([top, bottom], [{ position: DOWN, top: true }, { position: DOWN, top: false }]);
    expect(await intent(bottom.peer, { pause: {} }, 1), 'the bottom opens settings').toMatchObject({ status: 1 });
    await released([top, bottom]);
    expect(await intent(bottom.peer, { resume: {} }, 1)).toMatchObject({ status: 1 });
    await production.advance(1_000);
    await settle({ attacker: top, partner: bottom, results: [1, 2] });
    await heldIn([top, bottom], [{ position: DOWN, top: true }, { position: DOWN, top: false }]);
    top.peer.socket.close();
    await expect.poll(() => top.peer.closeCode, { timeout: 2_000, interval: 1 }).toBeDefined();
    await released([bottom]);
  });
});

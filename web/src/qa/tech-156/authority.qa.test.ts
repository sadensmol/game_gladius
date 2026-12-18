import { randomBytes } from 'node:crypto';
import { afterAll, afterEach, assert, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { Fixture } from '../shared-time/fixture';
import { APPLE, PLATE, SEED } from './authority-codec';
import { frames, intent, open, owner, resume, send } from './authority-peer';

const fixture = new Fixture();
beforeAll(async () => { await fixture.start(); }, 120_000);
beforeEach(async () => { await fixture.reset(); });
afterEach(async () => { await fixture.clear(); });
afterAll(async () => { await fixture.stop(); });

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

import { afterAll, afterEach, assert, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { Fixture } from '../shared-time/fixture';
import { frames, intent, open, owner, resume } from './authority-peer';
import { rawIntent } from './authority-codec';
import { PublicFixture } from './public-fixture';
import { board, onlyPeer, platform, publicOpen, reciprocal, sit, state } from './public-route';

const fixture = new Fixture();
const production = new PublicFixture();
beforeAll(async () => { await fixture.start(); await production.start(); }, 120_000);
beforeEach(async () => { await fixture.reset(); await production.reset(); });
afterEach(async () => { await fixture.clear(); await production.clear(); });
afterAll(async () => { await fixture.stop(); await production.stop(); });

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
    await platform(production, prepared, 'tsereteli');
    expect(await intent(prepared, { pause: {} }, 1)).toMatchObject({ status: 1 });
    await platform(production, rider, 'technicalUniversity');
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

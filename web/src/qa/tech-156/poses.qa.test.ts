import { afterAll, afterEach, assert, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { Fixture } from '../shared-time/fixture';
import { CHARACTER, CLIENT, frame, malformedSeatFrame, read } from './pose-codec';

const fixture = new Fixture();
beforeAll(async () => { await fixture.start(); }, 120_000);
beforeEach(async () => { await fixture.reset(); });
afterEach(async () => { await fixture.clear(); });
afterAll(async () => { await fixture.stop(); });

describe('accepted train poses', () => {
  it('relays a seated rider and restores standing through the real Go handler', async () => {
    const observer = await fixture.connect();
    observer.send({ join: { soloTimeMs: 480_000 } });
    observer.send({ here: { place: 'firstTrain', entry: 7, character: CHARACTER } });
    const rider = await fixture.connect();
    rider.send({ join: { soloTimeMs: 480_000 } });
    rider.send({ here: { place: 'firstTrain', character: CHARACTER } });
    await expect.poll(() => observer.latestPlayers()?.players).toHaveLength(1);
    rider.socket.send(frame(CLIENT, { here: { place: 'firstTrain', character: { ...CHARACTER, pose: 4, seat: 1, busy: true } } }));
    await vi.waitFor(() => expect(rider.closeCode !== undefined || observer.bytes.some((bytes) => read(bytes).players?.players?.[0]?.character.pose === 4)).toBe(true));
    expect(read(observer.bytes.filter((bytes) => read(bytes).players !== undefined).at(-1) ?? new Uint8Array()).players)
      .toMatchObject({ entry: 7, players: [{ character: { pose: 4, seat: 1 } }] });
    expect(rider.closeCode).toBeUndefined();
    rider.send({ here: { place: 'firstTrain', character: { ...CHARACTER, x: 0.75 } } });
    await expect.poll(() => observer.bytes.map((bytes) => read(bytes).players).filter(Boolean).at(-1))
      .toMatchObject({ entry: 7, players: [{ character: { pose: 1, x: 0.75 } }] });
    expect(read(observer.bytes.filter((bytes) => read(bytes).players !== undefined).at(-1) ?? new Uint8Array()).players?.players?.[0]?.character).not.toHaveProperty('seat');
  });

  it('retains the fourth seat for a later observer even when the rider omits busy', async () => {
    const rider = await fixture.connect();
    rider.send({ join: { soloTimeMs: 480_000 } });
    await expect.poll(() => rider.latestSession()).toMatchObject({ mode: 1 });
    rider.socket.send(frame(CLIENT, { here: { place: 'secondTrainBack', character: { ...CHARACTER, age: 50, gender: 2, pose: 4, seat: 4 } } }));
    await vi.waitFor(() => expect(rider.closeCode !== undefined || rider.bytes.some((bytes) => read(bytes).players !== undefined)).toBe(true));
    const observer = await fixture.connect();
    observer.send({ join: { soloTimeMs: 480_000 } });
    observer.send({ here: { place: 'secondTrainBack', entry: 9, character: CHARACTER } });
    await vi.waitFor(() => expect(rider.closeCode !== undefined || observer.bytes.some((bytes) => read(bytes).players?.players?.[0]?.character.seat === 4)).toBe(true));
    expect(observer.bytes.map((bytes) => read(bytes).players).filter(Boolean).at(-1))
      .toMatchObject({ entry: 9, players: [{ character: { pose: 4, seat: 4 } }] });
    expect(rider.closeCode).toBeUndefined();
    await expect.poll(() => rider.latestPlayers()?.players).toHaveLength(1);
    const observerID = rider.latestPlayers()?.players?.[0]?.id;
    const riderID = observer.latestPlayers()?.players?.[0]?.id;
    assert(observerID !== undefined && riderID !== undefined);
    rider.send({ five: { to: observerID } });
    observer.send({ five: { to: riderID } });
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(rider.frames.filter((value) => value.five !== undefined)).toEqual([]);
    expect(observer.frames.filter((value) => value.five !== undefined)).toEqual([]);
  });

  it.each([
    { name: 'a standing seat', frames: [
      frame(CLIENT, { here: { place: 'firstTrain', character: { ...CHARACTER, seat: 1 } } }),
      ...[undefined, 0, 99].map((seat) => frame(CLIENT, { here: { place: 'firstTrain', character: { ...CHARACTER, pose: 4, ...(seat === undefined ? {} : { seat }) } } })),
      frame(CLIENT, { here: { place: 'firstTrain', character: { ...CHARACTER, pose: 4, seat: 1, pushUpMs: 1 } } }),
      frame(CLIENT, { here: { place: 'club', character: { ...CHARACTER, pose: 4, seat: 1 } } }),
    ] },
    { name: 'duplicate seat tags', frames: [malformedSeatFrame('client', [72, 1, 72, 1])] },
    { name: 'a wrong-wire-type seat', frames: [malformedSeatFrame('client', [74, 1, 1])] },
  ])('policy-closes $name instead of silently stripping it', async ({ frames }) => {
    for (const bytes of frames) {
      const rider = await fixture.connect();
      rider.send({ join: { soloTimeMs: 480_000 } });
      await expect.poll(() => rider.latestSession()).toMatchObject({ mode: 1 });
      rider.socket.send(bytes);
      await expect.poll(() => rider.closeCode, { timeout: 2_000, interval: 10 }).toBe(1008);
    }
  });
});

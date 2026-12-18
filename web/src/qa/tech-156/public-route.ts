import { assert, expect } from 'vitest';

import type { Peer } from '../shared-time/fixture';
import { PROFILE, type Owner } from './authority-codec';
import { frames, intent, open, owner, type Observation } from './authority-peer';
import type { PublicFixture } from './public-fixture';

export function state(peer: Observation): Owner {
  const value = owner(peer);
  assert(value !== undefined, 'legal public setup uses a confirmed authoritative owner');
  return value;
}

export async function publicOpen(fixture: PublicFixture, profile: Record<string, unknown> = {}, soloTimeMs = 480_000): Promise<Peer> {
  const peer = await open(fixture, { soloTimeMs, profile: { ...PROFILE, age: 8, ...profile }, inventory: { slots: [] } });
  fixture.requireClock();
  expect(state(peer).place.room).toBe('bedroom');
  return peer;
}

export async function tick(fixture: PublicFixture, peers: readonly Observation[], ms: number): Promise<void> {
  expect(peers.every((peer) => (state(peer).actor.direction ?? 0) === 0 || [3, 4, 5].includes(state(peer).core.club?.phase ?? 0)), 'long waits have stopped input or an actual automatic club course').toBe(true);
  const before = peers.map((peer) => state(peer).gameTimeMs);
  await fixture.advance(ms);
  await expect.poll(() => peers.every((peer, index) => state(peer).gameTimeMs >= (before[index] ?? Infinity) + ms / 3 - 1), { timeout: 2_000, interval: 1 }).toBe(true);
}

export async function until(fixture: PublicFixture, peers: readonly Observation[], params: { ready: () => boolean; budgetMs: number; stepMs: number; why: string }): Promise<void> {
  for (let elapsed = 0; elapsed < params.budgetMs && !params.ready(); elapsed += params.stepMs) {
    await tick(fixture, peers, Math.min(params.stepMs, params.budgetMs - elapsed));
  }
  expect(params.ready(), params.why).toBe(true);
}

export async function walk(fixture: PublicFixture, peer: Peer, point: { x: number; reach: number }): Promise<void> {
  expect(Number.isFinite(point.x) && point.reach > 0).toBe(true);
  for (let step = 0; step < 400; step += 1) {
    const before = state(peer);
    const goal = Math.max(before.place.minX ?? 0, Math.min(before.place.maxX ?? 0, point.x));
    expect(Math.abs(goal - point.x) < point.reach, 'the actual profile/collider and descriptor must permit this target approach').toBe(true);
    const distance = goal - before.actor.worldX;
    if (Math.abs(before.actor.worldX - point.x) < point.reach) {
      expect(await intent(peer, { move: { direction: 0 } }, 1)).toMatchObject({ status: 1 });
      expect(Math.abs(state(peer).actor.worldX - point.x)).toBeLessThan(point.reach);
      return;
    }
    const direction = distance > 0 ? 1 : -1;
    expect(await intent(peer, { move: { direction } }, 1)).toMatchObject({ status: 1 });
    const speed = before.profile.age === 50 && before.profile.gender === 2 ? 60 : before.profile.age === 8 && before.profile.gender === 1 ? 184 : 276;
    await fixture.advance(Math.max(1, Math.min(200, Math.floor(Math.abs(distance) * 1000 / speed))));
    expect(await intent(peer, { move: { direction } }, 1)).toMatchObject({ status: 1 });
    expect(Math.abs(state(peer).actor.worldX - before.actor.worldX), 'an eligible legal approach must make actual server progress').toBeGreaterThan(0);
  }
  assert.fail('the real descriptor/gait route exceeds its finite movement sampling budget');
}

export async function approach(fixture: PublicFixture, peer: Peer, id: string): Promise<void> {
  const target = state(peer).place.targets?.find((value) => value.id === id);
  assert(target !== undefined, `the actual scoped place descriptor must expose ${id}`);
  await walk(fixture, peer, { x: target.centerX ?? 0, reach: target.reach });
}

export async function useTarget(fixture: PublicFixture, peer: Peer, id: string): Promise<void> {
  await approach(fixture, peer, id);
  const target = state(peer).place.targets?.find((value) => value.id === id);
  expect(target?.enabled, `the actual ${id} target must be eligible`).toBe(true);
  expect(await intent(peer, { useTarget: { targetId: target?.id } }, 1)).toMatchObject({ status: 1 });
}

export async function through(fixture: PublicFixture, peer: Peer, id: string, room: string, durationMs = 500): Promise<void> {
  const before = state(peer);
  await useTarget(fixture, peer, id);
  const captured = state(peer).core.transition;
  assert(captured !== undefined && captured.target === id, 'a legal door captures its real server transition before the wait');
  await tick(fixture, [peer], durationMs);
  await expect.poll(() => ({ room: state(peer).place.room, instance: state(peer).place.instance, entry: state(peer).entry ?? 0 }), { timeout: 2_000, interval: 1 })
    .toMatchObject({ room, instance: captured.destination, entry: expect.any(Number) });
  expect(state(peer).entry ?? 0).toBeGreaterThan(before.entry ?? 0);
}

export async function commonArea(fixture: PublicFixture, peer: Peer): Promise<void> {
  await through(fixture, peer, 'toiletDoor', 'toilet');
  await useTarget(fixture, peer, 'wardrobe');
  await useTarget(fixture, peer, 'kimono');
  expect(state(peer).actor.kimonoOn).toBe(true);
  await through(fixture, peer, 'leftDoor', 'bedroom');
  await through(fixture, peer, 'door', 'hall');
  await through(fixture, peer, 'door', 'kitchen');
  await through(fixture, peer, 'door', 'corridor');
  await approach(fixture, peer, 'door');
  const lift = state(peer).place.lift;
  assert(lift !== undefined, 'the actual qualified common-area descriptor includes the physical lift');
  if (!lift.doorsOpen || (lift.currentFloor ?? 0) !== state(peer).profile.floor) {
    expect(await intent(peer, { useTarget: { targetId: 'door' } }, 1)).toMatchObject({ status: 1 });
    await until(fixture, [peer], { ready: () => state(peer).place.lift?.doorsOpen === true && (state(peer).place.lift?.currentFloor ?? 0) === state(peer).profile.floor,
      budgetMs: 6000, stepMs: 1000, why: 'the real lift completes its empty pickup before explicit boarding' });
  }
  expect(await intent(peer, { useTarget: { targetId: 'door' } }, 1)).toMatchObject({ status: 1 });
  await tick(fixture, [peer], 1500);
  await expect.poll(() => state(peer).place.room, { timeout: 2_000, interval: 1 }).toBe('ground');
  expect(state(peer).actor.kimonoOn).toBe(true);
}

export async function platform(fixture: PublicFixture, peer: Peer, station: string): Promise<void> {
  await commonArea(fixture, peer);
  await through(fixture, peer, 'leftDoor', 'street');
  await through(fixture, peer, 'door', station);
}

export async function board(fixture: PublicFixture, peers: readonly Peer[], room: string, instance?: string): Promise<void> {
  for (const peer of peers) await approach(fixture, peer, 'trainDoor');
  await until(fixture, peers, { ready: () => peers.every((peer) => {
    const place = state(peer).place;
    if (place.targets?.some((target) => target.id === 'trainDoor' && target.enabled === true) !== true) return false;
    const journey = place.journey ?? snapshot(peer)?.world?.journey;
    assert(journey !== undefined, 'an enabled actual train door needs its real journey/deadline observation');
    return journey.train === room && journey.doorsOpen === true && journey.nextEventGameMs - state(peer).gameTimeMs >= 500 / 3;
  }), budgetMs: 30_000, stepMs: 1000, why: 'the next real enabled boarding window must permit the requested ordinary train route' });
  const destinations: string[] = [];
  for (const peer of peers) {
    expect(await intent(peer, { useTarget: { targetId: 'trainDoor' } }, 1)).toMatchObject({ status: 1 });
    const transition = state(peer).core.transition;
    assert(transition !== undefined && transition.target === 'trainDoor');
    if (instance !== undefined) expect(transition.destination, 'late boarding must capture the same actual run, not merely its room name').toBe(instance);
    destinations.push(transition.destination);
  }
  expect(new Set(destinations).size).toBe(1);
  await tick(fixture, peers, 500);
  await expect.poll(() => peers.every((peer, index) => state(peer).place.room === room && state(peer).place.instance === destinations[index]), { timeout: 2_000, interval: 1 }).toBe(true);
}

export async function sit(fixture: PublicFixture, peer: Peer, seatNumber: number): Promise<number> {
  const seat = state(peer).place.seats?.find((value) => value.seat === seatNumber);
  assert(seat?.anchor !== undefined, 'the exact requested seat needs an actual canonical anchor');
  expect(seat.occupant ?? 0, `the actual route must provide a bounded legitimate seat${seatNumber} opportunity; no NPC removal or random retry`).toBe(0);
  await walk(fixture, peer, { x: seat.anchor.worldX ?? 0, reach: 75 });
  expect(state(peer).place.seats?.find((value) => value.seat === seatNumber)?.occupant ?? 0, 'the exact seat stays available through the real approach').toBe(0);
  const standingX = state(peer).actor.worldX;
  expect(await intent(peer, { sit: { seat: seatNumber } }, 1)).toMatchObject({ status: 1 });
  expect(state(peer).actor).toMatchObject({ pose: 4, seat: seatNumber });
  return standingX;
}

export function snapshot(peer: Observation) {
  const current = state(peer);
  return frames(peer).filter((value) => value.players?.generation === current.generation && (value.players.entry ?? 0) === (current.entry ?? 0)).at(-1)?.players;
}

export function onlyPeer(peer: Observation) {
  const players = snapshot(peer)?.players;
  assert(players !== undefined && players.length === 1, 'this real isolated public fixture has one reciprocal peer');
  const player = players[0]; assert(player !== undefined);
  return player;
}

export async function reciprocal(first: Observation, second: Observation): Promise<void> {
  await expect.poll(() => snapshot(first)?.players?.length === 1 && snapshot(second)?.players?.length === 1, { timeout: 2_000, interval: 1 }).toBe(true);
  expect(state(first).place.instance).toBe(state(second).place.instance);
  expect(onlyPeer(first).id).not.toBe(onlyPeer(second).id);
}

export async function readyClub(fixture: PublicFixture, peer: Peer): Promise<void> {
  await until(fixture, [peer], { ready: () => state(peer).core.club?.phase === 6, budgetMs: 120_000, stepMs: 60_000,
    why: 'actual greeting, warm-up and gathering finish before club eligibility; QA never sets a ready flag' });
}

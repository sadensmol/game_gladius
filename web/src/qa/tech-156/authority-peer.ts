import { randomBytes } from 'node:crypto';
import { assert, expect } from 'vitest';

import type { Peer } from '../shared-time/fixture';
import { decode, encode, type Frame, type Owner, type Result, SEED } from './authority-codec';

export type Observation = Pick<Peer, 'bytes' | 'closeCode'>;
type Connector = { connect(): Promise<Peer> };
const cache = new WeakMap<Observation, Frame[]>();

export function frames(peer: Observation): Frame[] {
  const decoded = cache.get(peer) ?? [];
  for (let index = decoded.length; index < peer.bytes.length; index += 1) {
    const bytes = peer.bytes[index]; assert(bytes !== undefined);
    decoded.push(decode(bytes));
  }
  cache.set(peer, decoded);
  return decoded;
}
export function owner(peer: Observation): Owner | undefined { return frames(peer).filter((value) => value.ownerSnapshot !== undefined).at(-1)?.ownerSnapshot; }
export function send(peer: Peer, value: Record<string, unknown>): void { peer.socket.send(encode('Client', value)); }

export async function open(fixture: Connector, seed: Record<string, unknown> = SEED): Promise<Peer> {
  const peer = await fixture.connect();
  send(peer, { openGame: { create: { ...seed, startNonce: randomBytes(32) } } });
  await expect.poll(() => peer.closeCode !== undefined || frames(peer).some((value) => value.openResult !== undefined), { timeout: 2_000, interval: 10 }).toBe(true);
  const all = frames(peer);
  const result = all.find((value) => value.openResult !== undefined)?.openResult;
  const state = owner(peer);
  const session = all.filter((value) => value.session !== undefined).at(-1)?.session;
  expect({ status: result?.status, generation: result?.generation, complete: state?.inventory !== undefined && state.core !== undefined && state.actor !== undefined && state.place !== undefined && state.profile !== undefined,
    correlated: state !== undefined && result !== undefined && state.generation === result.generation && state.sequence >= (result.ownerSequence ?? 0) && session?.generation === state.generation,
    close: peer.closeCode }, 'a real v2 OpenGame must establish complete correlated ownership, not a legacy policy close')
    .toMatchObject({ status: 1, generation: expect.any(Number), complete: true, correlated: true, close: undefined });
  assert(state !== undefined);
  expect(state.generation).toBeGreaterThan(0);
  expect(state.sequence).toBeGreaterThan(0);
  return peer;
}

export async function intent(peer: Peer, body: Record<string, unknown>, interval = 10): Promise<Result> {
  const before = owner(peer); assert(before !== undefined);
  const request = (before.appliedRequest ?? 0) + 1;
  send(peer, { intent: { generation: before.generation, request, entry: before.entry ?? 0, ...body } });
  await expect.poll(() => {
    const result = frames(peer).find((value) => value.intentResult?.generation === before.generation && value.intentResult.request === request)?.intentResult;
    const state = owner(peer);
    return peer.closeCode !== undefined || (result !== undefined && state !== undefined && state.sequence >= result.ownerSequence && (state.appliedRequest ?? 0) >= request);
  }, { timeout: 2_000, interval }).toBe(true);
  const result = frames(peer).find((value) => value.intentResult?.generation === before.generation && value.intentResult.request === request)?.intentResult;
  assert(result !== undefined, 'the current owner must receive its correlated intent result');
  expect(peer.closeCode).toBeUndefined();
  return result;
}

export async function resume(fixture: Connector, previous: Peer): Promise<Peer> {
  const current = owner(previous); assert(current !== undefined);
  const credential = frames(previous).find((value) => value.ownerSnapshot?.resumeCredential !== undefined)?.ownerSnapshot?.resumeCredential;
  assert(credential !== undefined && credential.length === 32, 'attach supplies a private recovery capability');
  const peer = await fixture.connect();
  send(peer, { openGame: { resume: { credential, confirmedSequence: current.sequence } } });
  await expect.poll(() => peer.closeCode !== undefined || frames(peer).some((value) => value.openResult !== undefined)).toBe(true);
  const result = frames(peer).find((value) => value.openResult !== undefined)?.openResult;
  const state = owner(peer);
  expect({ status: result?.status, ready: state !== undefined && state.generation === result?.generation && state.sequence >= (result?.ownerSequence ?? 0), close: peer.closeCode })
    .toMatchObject({ status: 2, ready: true, close: undefined });
  assert(state !== undefined);
  expect(state.generation).toBeGreaterThan(current.generation);
  expect(state.inventory).toEqual(current.inventory);
  return peer;
}

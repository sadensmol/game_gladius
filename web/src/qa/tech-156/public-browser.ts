import { assert, expect, vi } from 'vitest';

import { GameClock } from '../../game-clock';
import { serverMeeting } from '../../meet/meeting';
import type { Peer } from '../shared-time/fixture';
import { call } from './authority-client';
import { frames, owner, type Observation } from './authority-peer';
import type { PublicFixture } from './public-fixture';
import { state } from './public-route';

export async function attachBrowser(fixture: PublicFixture, previous: Peer) {
  const before = state(previous);
  const credential = frames(previous).find((value) => value.ownerSnapshot?.resumeCredential !== undefined)?.ownerSnapshot?.resumeCredential;
  assert(credential !== undefined && credential.length === 32);
  const store = new Map<string, string>([['gladius.authority', JSON.stringify({ format: 1, kind: 'attached', generation: before.generation,
    confirmedSequence: before.sequence, credential: Buffer.from(credential).toString('base64url') })]]);
  const observations: Observation[] = [];
  const sockets: WebSocket[] = [];
  const NativeSocket = globalThis.WebSocket;
  class CapturedSocket extends NativeSocket {
    constructor(url: string | URL, protocols?: string | string[]) {
      super(url, protocols);
      this.binaryType = 'arraybuffer';
      const observation: Observation = { bytes: [], closeCode: undefined };
      observations.push(observation); sockets.push(this);
      this.addEventListener('message', ({ data }: MessageEvent<unknown>) => {
        assert(data instanceof ArrayBuffer, 'the real browser receives binary production frames');
        observation.bytes.push(new Uint8Array(data));
      });
      this.addEventListener('close', (event) => { observation.closeCode = event.code; });
    }
  }
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); }, removeItem: (key: string) => { store.delete(key); } });
  vi.stubGlobal('location', new URL(fixture.address));
  vi.stubGlobal('WebSocket', CapturedSocket);
  const clock = new GameClock();
  const session = serverMeeting(clock);
  call(session, 'initialize', { soloTimeMs: before.gameTimeMs,
    profile: { gender: 'girl', age: 8, kimono: 'black', belt: 'white', homeStop: 'varketili', floor: 1 },
    inventory: { slots: [undefined, undefined, undefined, undefined] } });
  session.start();
  await expect.poll(() => observations.some((value) => value.closeCode !== undefined || frames(value).some((frame) => frame.openResult !== undefined)), { timeout: 2_000, interval: 1 }).toBe(true);
  const observation = observations.at(-1); assert(observation !== undefined);
  await expect.poll(() => call(session, 'authority'), { timeout: 2_000, interval: 1 }).toMatchObject({ kind: 'ready' });
  expect(owner(observation)?.place.instance).toBe(before.place.instance);
  expect(owner(observation)?.generation).toBeGreaterThan(before.generation);
  return {
    session, clock, observation,
    socket: (): WebSocket => { const socket = sockets.at(-1); assert(socket !== undefined); return socket; },
    intent: async (value: Record<string, unknown>): Promise<number> => {
      const request = call(session, 'sendIntent', value);
      assert(typeof request === 'number' && request > 0, 'the real managed queue accepts the current action');
      await expect.poll(() => {
        const current = owner(observation);
        const result = frames(observation).find((frame) => current !== undefined && frame.intentResult !== undefined && frame.intentResult.generation === current.generation && frame.intentResult.request === request)?.intentResult;
        return result !== undefined && current !== undefined && result.status === 1 && current.sequence >= result.ownerSequence && (current.appliedRequest ?? 0) >= request;
      }, { timeout: 2_000, interval: 1 }).toBe(true);
      return request;
    },
    close: async (): Promise<void> => {
      session.destroy();
      await expect.poll(() => sockets.every((socket) => socket.readyState === NativeSocket.CLOSED), { timeout: 2_000 }).toBe(true);
    },
  };
}

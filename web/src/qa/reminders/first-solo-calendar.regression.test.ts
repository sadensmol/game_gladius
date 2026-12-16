import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import { GameClock } from '../../game-clock';
import type { BootstrapSeed } from '../../meet/gameplay';
import { serverMeeting } from '../../meet/meeting';
import { clockText } from '../../scenes/clock';
import { AuthoritySocket, SESSION, SNAPSHOT } from '../tech-156/authority-client';

const APP_SEED: BootstrapSeed = {
  soloTimeMs: 480_000,
  profile: { gender: 'girl', age: 8, kimono: 'black', belt: 'white', homeStop: 'varketili', floor: 1 },
  inventory: { slots: [undefined, undefined, undefined, undefined] },
};

vi.mock('phaser', () => ({ Scene: class {} }));

beforeEach(() => {
  vi.useFakeTimers();
  AuthoritySocket.all = [];
  const store = new Map<string, string>();
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); }, removeItem: (key: string) => { store.delete(key); } });
  vi.stubGlobal('location', new URL('https://game.test/'));
  vi.stubGlobal('WebSocket', AuthoritySocket);
});
afterEach(() => { vi.clearAllTimers(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('initial solo Session calendar adoption (TECH-150 B5)', () => {
  it('adopts a non-echo first solo calendar and its training reminder without inventing elapsed duration', () => {
    const clock = new GameClock();
    const meeting = serverMeeting(clock);
    try {
      meeting.initialize(APP_SEED);
      meeting.start();
      const socket = AuthoritySocket.all[0];
      assert(socket !== undefined);
      socket.open();
      expect(socket.messages()[0]).toMatchObject({ version: 2, openGame: { create: { soloTimeMs: 480_000 } } });
      clock.run(6_000);
      expect(clock.worldTime()).toEqual({ totalMs: 482_000, elapsedMs: 2_000, mode: 'solo' });
      socket.receive({ session: { ...SESSION, sequence: 1, mode: 1, gameTimeMs: 2_040_000 } });
      socket.receive({ ownerSnapshot: { ...SNAPSHOT, gameTimeMs: 2_040_000, resumeCredential: new Uint8Array(32).fill(7) } });
      socket.receive({ openResult: { status: 1, generation: 1, ownerSequence: 1 } });
      expect.soft(clock.totalMs(), 'the first solo snapshot can be a final demoted calendar, not a Join echo').toBe(2_040_000);
      expect.soft(clock.rebaseMs(), 'calendar adoption records only the signed source correction').toBe(1_558_000);
      expect(clock.worldTime().elapsedMs).toBe(2_000);
      expect.soft(clockText(clock, 'en')).toBe('Tuesday, 10:00 · Training 10:00');
      clock.run(3_000);
      expect.soft(clock.totalMs(), 'solo play continues from the adopted calendar').toBe(2_041_000);
      expect(clock.worldTime().elapsedMs).toBe(3_000);
    } finally {
      meeting.destroy();
    }
  });

  it('preserves genuine post-Join solo advancement when the first solo snapshot echoes that Join', () => {
    const clock = new GameClock();
    const meeting = serverMeeting(clock);
    try {
      meeting.initialize(APP_SEED);
      meeting.start();
      const socket = AuthoritySocket.all[0];
      assert(socket !== undefined);
      socket.open();
      expect(socket.messages()[0]).toMatchObject({ version: 2, openGame: { create: { soloTimeMs: 480_000 } } });
      clock.run(6_000);
      socket.receive({ session: { ...SESSION, sequence: 1, mode: 1, gameTimeMs: 480_000 } });
      socket.receive({ ownerSnapshot: { ...SNAPSHOT, gameTimeMs: 480_000, resumeCredential: new Uint8Array(32).fill(7) } });
      socket.receive({ openResult: { status: 1, generation: 1, ownerSequence: 1 } });
      expect(clock.worldTime()).toEqual({ totalMs: 480_000, elapsedMs: 2_000, mode: 'solo' });
      expect(clock.rebaseMs()).toBe(-2_000);
      clock.run(3_000);
      expect(clockText(clock, 'en')).toBe('Monday, 8:01');
      expect(clock.worldTime()).toEqual({ totalMs: 481_000, elapsedMs: 3_000, mode: 'solo' });
    } finally {
      meeting.destroy();
    }
  });
});

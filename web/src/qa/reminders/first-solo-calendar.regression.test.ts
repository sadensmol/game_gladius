import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import { GameClock } from '../../game-clock';
import { serverMeeting } from '../../meet/meeting';
import { clockText } from '../../scenes/clock';
import { EPOCH } from '../shared-time/codec';
import { FakeSocket, openPage } from '../shared-time/fake-socket';

vi.mock('phaser', () => ({ Scene: class {} }));

beforeEach(() => {
  vi.useFakeTimers();
  openPage();
});
afterEach(() => { vi.clearAllTimers(); vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('initial solo Session calendar adoption (TECH-150 B5)', () => {
  it('adopts a non-echo first solo calendar and its training reminder without inventing elapsed duration', () => {
    const clock = new GameClock();
    const meeting = serverMeeting(clock);
    try {
      meeting.start();
      const socket = FakeSocket.all[0];
      assert(socket !== undefined);
      socket.open();
      expect(socket.messages()[0]).toEqual({ version: 1, join: { soloTimeMs: 480_000 } });
      clock.run(6_000);
      expect(clock.worldTime()).toEqual({ totalMs: 482_000, elapsedMs: 2_000, mode: 'solo' });
      socket.receive({ session: { epoch: EPOCH, sequence: 1, mode: 1, gameTimeMs: 2_040_000 } });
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
      meeting.start();
      const socket = FakeSocket.all[0];
      assert(socket !== undefined);
      socket.open();
      expect(socket.messages()[0]).toEqual({ version: 1, join: { soloTimeMs: 480_000 } });
      clock.run(6_000);
      socket.receive({ session: { epoch: EPOCH, sequence: 1, mode: 1, gameTimeMs: 480_000 } });
      expect(clock.worldTime()).toEqual({ totalMs: 482_000, elapsedMs: 2_000, mode: 'solo' });
      expect(clock.rebaseMs()).toBe(0);
      clock.run(3_000);
      expect(clockText(clock, 'en')).toBe('Monday, 8:03');
      expect(clock.worldTime()).toEqual({ totalMs: 483_000, elapsedMs: 3_000, mode: 'solo' });
    } finally {
      meeting.destroy();
    }
  });
});

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { SharedCharacter } from '../../meet/wire';
import { client, ready, SNAPSHOT } from '../tech-156/authority-client';

const ME: SharedCharacter = { x: 0, pose: 'stand', gender: 'girl', age: 8, kimono: 'black' };

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.clearAllTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('outgoing presence batching', () => {
  it('limits bursts, flushes the final position without another frame, and suppresses unchanged state (TECH-129 B5)', () => {
    const { session: meeting, socket } = client();
    try {
      ready(socket);
      const afterOpen = socket.sent.length;
      for (const x of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]) {
        vi.advanceTimersByTime(16);
        meeting.here('samgori', { ...ME, x });
      }
      expect(socket.sent, 'client-finalized here never emits wire frames').toHaveLength(afterOpen);

      const first = meeting.sendIntent({ kind: 'move', direction: 1 });
      const second = meeting.sendIntent({ kind: 'move', direction: 0 });
      expect(first).toBe(1);
      expect(second).toBe(2);
      expect(socket.messages().filter((frame) => frame.intent !== undefined), 'one intent in flight at a time').toHaveLength(1);

      socket.receive({ ownerSnapshot: { ...SNAPSHOT, sequence: 2, appliedRequest: 1 } });
      socket.receive({ intentResult: { generation: 1, request: 1, status: 1, ownerSequence: 2 } });
      expect(socket.messages().filter((frame) => frame.intent !== undefined), 'next queued intent flushes on confirmation').toMatchObject([
        { intent: { generation: 1, request: 1, move: { direction: 1 } } },
        { intent: { generation: 1, request: 2, move: {} } },
      ]);

      socket.receive({ ownerSnapshot: { ...SNAPSHOT, sequence: 3, appliedRequest: 2 } });
      socket.receive({ intentResult: { generation: 1, request: 2, status: 1, ownerSequence: 3 } });
      const finalCount = socket.messages().filter((frame) => frame.intent !== undefined).length;
      vi.advanceTimersByTime(1_000);
      expect(socket.messages().filter((frame) => frame.intent !== undefined), 'no repeats after final confirmation').toHaveLength(finalCount);
    } finally { meeting.destroy(); }
  });
});

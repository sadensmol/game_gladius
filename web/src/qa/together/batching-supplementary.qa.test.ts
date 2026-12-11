import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { serverMeeting } from '../../meet/meeting';
import type { SharedCharacter } from '../../meet/wire';
import { FakeSocket, openPage } from './fake-server';

const ME: SharedCharacter = { x: 0, pose: 'stand', gender: 'girl', age: 8, kimono: 'black' };

beforeEach(() => {
  vi.useFakeTimers();
  openPage('https://game.test/');
});

afterEach(() => {
  vi.clearAllTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('outgoing presence batching', () => {
  it('limits bursts, flushes the final position without another frame, and suppresses unchanged state (TECH-129 B5)', () => {
    const meeting = serverMeeting();
    meeting.here('samgori', ME);
    expect(FakeSocket.all).toHaveLength(1);
    const socket = FakeSocket.all[0];
    socket?.open();
    expect(socket?.sent).toEqual([JSON.stringify({ type: 'here', place: 'samgori', ...ME })]);

    for (const x of [0.1, 0.2, 0.3, 0.4, 0.5, 0.6]) {
      vi.advanceTimersByTime(16);
      meeting.here('samgori', { ...ME, x });
      expect(socket?.sent, 'no send within the first 100 ms').toHaveLength(1);
    }
    vi.advanceTimersByTime(3);
    expect(socket?.sent, 'still before the next send interval').toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(socket?.sent.map((text) => JSON.parse(text))).toEqual([
      { type: 'here', place: 'samgori', ...ME },
      { type: 'here', place: 'samgori', ...ME, x: 0.6 },
    ]);

    for (let frame = 0; frame < 10; frame += 1) {
      meeting.here('samgori', { ...ME, x: 0.6 });
      vi.advanceTimersByTime(10);
    }
    expect(socket?.sent, 'unchanged frames send nothing').toHaveLength(2);

    meeting.here('samgori', { ...ME, x: 0.7 });
    meeting.here('samgori', { ...ME, x: 0.8 });
    vi.advanceTimersByTime(99);
    expect(socket?.sent, 'the last movement remains queued').toHaveLength(3);
    vi.advanceTimersByTime(1);
    expect(socket?.sent.map((text) => JSON.parse(text))).toEqual([
      { type: 'here', place: 'samgori', ...ME },
      { type: 'here', place: 'samgori', ...ME, x: 0.6 },
      { type: 'here', place: 'samgori', ...ME, x: 0.7 },
      { type: 'here', place: 'samgori', ...ME, x: 0.8 },
    ]);
    vi.advanceTimersByTime(1_000);
    expect(socket?.sent, 'no repeats after the final position').toHaveLength(4);
  });
});

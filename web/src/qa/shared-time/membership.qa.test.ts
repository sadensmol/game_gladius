import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GameClock } from '../../game-clock';
import { serverMeeting } from '../../meet/meeting';
import { CHARACTER, EPOCH, serverFrame } from './codec';
import { FakeSocket, openPage } from './fake-socket';

const ME = { x: 0.5, pose: 'stand', gender: 'girl', age: 8, kimono: 'black' } as const;
const SESSION = { epoch: EPOCH, sequence: 1, mode: 2, gameTimeMs: 900_000 };
const PEER = { id: 7, ...ME };

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['performance', 'Date', 'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
  openPage();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.clearAllTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('game membership', () => {
  it('starts once without public presence and applies the server calendar in a private room', () => {
    const clock = new GameClock();
    const meeting = serverMeeting(clock);
    meeting.start();
    meeting.start();
    expect(FakeSocket.all).toHaveLength(1);
    const socket = FakeSocket.all[0];
    expect(socket).toBeDefined();
    if (socket === undefined) return;
    socket.open();
    expect(socket.binaryType).toBe('arraybuffer');
    expect(socket.messages()).toEqual([{ version: 1, join: { soloTimeMs: 480_000 } }]);
    socket.receive({ session: SESSION });
    expect(meeting.session()).toEqual({ ...SESSION, mode: 'shared' });
    expect(clock.worldTime()).toEqual({ totalMs: 900_000, elapsedMs: 0, mode: 'shared' });
    meeting.stop();
    expect(socket.readyState).toBe(FakeSocket.CLOSED);
    vi.advanceTimersByTime(30_000);
    expect(FakeSocket.all).toHaveLength(1);
  });

  it('keeps invisible membership and shared time through repeated away and room changes', () => {
    const clock = new GameClock();
    const meeting = serverMeeting(clock);
    meeting.here('samgori', ME);
    const socket = FakeSocket.all[0];
    expect(socket).toBeDefined();
    if (socket === undefined) return;
    socket.open();
    socket.receive({ session: SESSION });
    meeting.away();
    meeting.away();
    socket.receive({ session: { ...SESSION, sequence: 2, gameTimeMs: 901_000 } });
    expect(meeting.session()).toEqual({ ...SESSION, sequence: 2, gameTimeMs: 901_000, mode: 'shared' });
    expect(clock.totalMs()).toBe(901_000);
    expect(socket.readyState).toBe(FakeSocket.OPEN);
    expect(meeting.others()).toEqual([]);
    meeting.here('firstTrain', ME);
    vi.advanceTimersByTime(100);
    expect(FakeSocket.all).toHaveLength(1);
    expect(socket.messages().filter((frame) => frame.join !== undefined)).toHaveLength(1);
  });

  it('keeps current peers and high fives isolated from previous scene entries', () => {
    const meeting = serverMeeting(new GameClock());
    meeting.here('samgori', ME);
    const socket = FakeSocket.all[0];
    expect(socket).toBeDefined();
    if (socket === undefined) return;
    socket.open();
    socket.receive({ session: SESSION });
    socket.receive({ players: { players: [{ id: 7, character: CHARACTER }] } });
    expect(meeting.others()).toEqual([PEER]);
    meeting.away();
    meeting.here('samgori', ME);
    socket.receive({ players: { entry: 1, players: [{ id: 7, character: CHARACTER }] } });
    expect(meeting.others()).toEqual([PEER]);
    socket.receive({ players: { players: [] } });
    socket.receive({ five: { from: 7 } });
    expect(meeting.others()).toEqual([PEER]);
    expect(meeting.takeFives()).toEqual([]);
    socket.receive({ five: { entry: 1, from: 7 } });
    expect(meeting.takeFives()).toEqual([7]);
  });

  it('rejects old sockets stale sequences and malformed server frames without overwriting current state', () => {
    const clock = new GameClock();
    const meeting = serverMeeting(clock);
    meeting.here('samgori', ME);
    const old = FakeSocket.all[0];
    expect(old).toBeDefined();
    if (old === undefined) return;
    old.open();
    old.receive({ session: SESSION });
    old.close();
    vi.advanceTimersByTime(1_000);
    const current = FakeSocket.all[1];
    expect(current).toBeDefined();
    if (current === undefined) return;
    current.open();
    current.receive({ session: { ...SESSION, sequence: 5, gameTimeMs: 800_000 } });
    current.receive({ players: { players: [{ id: 7, character: CHARACTER }] } });
    current.receive({ session: { ...SESSION, sequence: 4, gameTimeMs: 8_000_000 } });
    current.receive({ session: { ...SESSION, sequence: 5, gameTimeMs: 9_000_000 } });
    for (const bytes of [
      new Uint8Array([0]), new Uint8Array(4097),
      serverFrame({ version: 2, session: { ...SESSION, sequence: 6 } }),
      serverFrame({ session: { ...SESSION, sequence: '9007199254740992' } }),
      serverFrame({ session: { ...SESSION, sequence: 6, gameTimeMs: Number.NaN } }),
      serverFrame({ session: { ...SESSION, sequence: 6, mode: 99 } }),
    ]) current.receiveRaw(bytes);
    old.receive({ session: { ...SESSION, sequence: 99, gameTimeMs: 7_000_000 } });
    old.receive({ players: { players: [] } });
    old.receive({ five: { from: 7 } });
    expect(meeting.session()).toEqual({ ...SESSION, sequence: 5, gameTimeMs: 800_000, mode: 'shared' });
    expect(clock.totalMs()).toBe(800_000);
    expect(meeting.others()).toEqual([PEER]);
    expect(meeting.takeFives()).toEqual([]);
  });

  it('batches the latest binary presence and sends restored eligibility before a high five', () => {
    const meeting = serverMeeting(new GameClock());
    meeting.here('club', ME, true);
    const socket = FakeSocket.all[0];
    expect(socket).toBeDefined();
    if (socket === undefined) return;
    socket.open();
    socket.receive({ session: SESSION });
    vi.advanceTimersByTime(100);
    socket.receive({ players: { players: [{ id: 7, character: CHARACTER }] } });
    meeting.here('club', { ...ME, x: 0.6 });
    meeting.here('club', { ...ME, x: 0.7 });
    meeting.giveFive(7);
    vi.advanceTimersByTime(100);
    const messages = socket.messages();
    expect(messages.filter((frame) => frame.here !== undefined).at(-1)?.here?.character).toMatchObject({ ...CHARACTER, x: 0.7 });
    expect(messages.at(-1)?.five).toEqual({ to: 7 });
    expect(messages.findIndex((frame) => frame.here?.character?.x === 0.7)).toBeLessThan(messages.findIndex((frame) => frame.five !== undefined));
    const count = messages.filter((frame) => frame.here !== undefined).length;
    meeting.here('club', { ...ME, x: 0.7 });
    vi.advanceTimersByTime(100);
    expect(socket.messages().filter((frame) => frame.here !== undefined)).toHaveLength(count);
  });

  it('uses bounded exponential retries and resets backoff after a valid invisible session', () => {
    const meeting = serverMeeting(new GameClock());
    meeting.start();
    expect(FakeSocket.all).toHaveLength(1);
    for (const [index, delay] of [1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000].entries()) {
      FakeSocket.all[index]?.close();
      vi.advanceTimersByTime(delay - 1);
      expect(FakeSocket.all).toHaveLength(index + 1);
      vi.advanceTimersByTime(1);
      expect(FakeSocket.all).toHaveLength(index + 2);
    }
    const last = FakeSocket.all.at(-1);
    last?.open();
    last?.receive({ session: SESSION });
    last?.close();
    vi.advanceTimersByTime(1_000);
    expect(FakeSocket.all).toHaveLength(9);
  });

  it('caps silent shared interpolation at three seconds and falls back without ghost peers', () => {
    const clock = new GameClock();
    const meeting = serverMeeting(clock);
    meeting.here('club', ME);
    const socket = FakeSocket.all[0];
    expect(socket).toBeDefined();
    if (socket === undefined) return;
    socket.open();
    socket.receive({ session: SESSION });
    socket.receive({ players: { players: [{ id: 7, character: CHARACTER }] } });
    expect(clock.shared()).toBe(true);
    vi.advanceTimersByTime(3_100);
    expect(clock.shared()).toBe(false);
    expect(clock.totalMs()).toBe(901_000);
    expect(clock.worldTime().elapsedMs).toBe(1_000);
    expect(meeting.others()).toEqual([]);
    expect(socket.readyState).toBe(FakeSocket.CLOSED);
  });
});

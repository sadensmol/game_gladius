import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import { GameClock } from '../../game-clock';
import { serverMeeting } from '../../meet/meeting';
import { APP_SEED } from '../tech-156/authority-codec';
import { AuthoritySocket, call, client, PUBLIC_PEER, ready, SESSION as AUTH_SESSION, SNAPSHOT, view } from '../tech-156/authority-client';
import { openPage } from './fake-socket';

const ME = { x: 0.5, pose: 'stand', gender: 'girl', age: 8, kimono: 'black' } as const;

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
    AuthoritySocket.all = [];
    vi.stubGlobal('WebSocket', AuthoritySocket);
    const clock = new GameClock();
    const meeting = serverMeeting(clock);
    try {
      call(meeting, 'initialize', APP_SEED);
      meeting.start();
      meeting.start();
      expect(AuthoritySocket.all).toHaveLength(1);
      const socket = AuthoritySocket.all[0];
      assert(socket !== undefined);
      socket.open();
      expect(socket.binaryType).toBe('arraybuffer');
      expect(socket.messages()).toMatchObject([{ version: 2, openGame: { create: { soloTimeMs: 480_000 } } }]);
      socket.receive({ session: { ...AUTH_SESSION, gameTimeMs: 900_000 } });
      socket.receive({ ownerSnapshot: { ...SNAPSHOT, gameTimeMs: 900_000, resumeCredential: new Uint8Array(32).fill(7) } });
      socket.receive({ openResult: { status: 1, generation: 1, ownerSequence: 1 } });
      expect(meeting.session()).toEqual({ epoch: AUTH_SESSION.epoch, sequence: 1, mode: 'shared', gameTimeMs: 900_000 });
      expect(clock.worldTime()).toEqual({ totalMs: 900_000, elapsedMs: 0, mode: 'shared' });
      meeting.stop();
      expect(socket.readyState).toBe(AuthoritySocket.CLOSED);
      vi.advanceTimersByTime(30_000);
      expect(AuthoritySocket.all).toHaveLength(1);
    } finally { meeting.destroy(); }
  });

  it('keeps invisible membership and shared time through repeated away and room changes', () => {
    const { session: meeting, socket, clock } = client();
    try {
      socket.receive({ session: { ...AUTH_SESSION, gameTimeMs: 900_000 } });
      socket.receive({ ownerSnapshot: { ...SNAPSHOT, gameTimeMs: 900_000, resumeCredential: new Uint8Array(32).fill(7) } });
      socket.receive({ openResult: { status: 1, generation: 1, ownerSequence: 1 } });
      meeting.away();
      meeting.away();
      socket.receive({ session: { ...AUTH_SESSION, sequence: 2, gameTimeMs: 901_000 } });
      expect(meeting.session()).toEqual({ epoch: AUTH_SESSION.epoch, sequence: 2, gameTimeMs: 901_000, mode: 'shared' });
      expect(clock.totalMs()).toBe(901_000);
      expect(socket.readyState).toBe(AuthoritySocket.OPEN);
      expect(meeting.others()).toEqual([]);
      meeting.here('firstTrain', ME);
      vi.advanceTimersByTime(100);
      expect(AuthoritySocket.all).toHaveLength(1);
      expect(socket.messages().filter((frame) => frame.openGame !== undefined)).toHaveLength(1);
      expect(socket.messages().some((frame) => 'here' in frame)).toBe(false);
    } finally { meeting.destroy(); }
  });

  it('keeps current peers and high fives isolated from previous scene entries', () => {
    const { session: meeting, socket } = client();
    try {
      ready(socket);
      expect(call(meeting, 'authority')).toMatchObject({ kind: 'ready', generation: 1 });
      socket.receive({ players: { generation: 1, sequence: 1, players: [PUBLIC_PEER] } });
      expect(meeting.others()).toMatchObject([{ id: 7, x: 0.25 }]);
      socket.receive({ ownerSnapshot: { ...SNAPSHOT, sequence: 2, entry: 1 } });
      socket.receive({ players: { generation: 1, sequence: 2, entry: 1, players: [PUBLIC_PEER] } });
      const accepted = meeting.others();
      socket.receive({ players: { generation: 1, sequence: 3, entry: 0, players: [] } });
      socket.receive({ five: { generation: 1, publicSequence: 3, entry: 0, from: 7 } });
      expect(meeting.others()).toEqual(accepted);
      expect(meeting.takeFives()).toEqual([]);
      socket.receive({ five: { generation: 1, publicSequence: 2, entry: 1, from: 7 } });
      expect(meeting.takeFives()).toEqual([7]);
    } finally { meeting.destroy(); }
  });

  it('rejects old sockets stale sequences and malformed server frames without overwriting current state', () => {
    const { session: meeting, socket: old, clock } = client();
    try {
      ready(old);
      expect(call(meeting, 'authority')).toMatchObject({ kind: 'ready' });
      old.close();
      vi.advanceTimersByTime(1000);
      const current = AuthoritySocket.all[1];
      assert(current !== undefined, 'managed recovery creates a replacement socket');
      current.open(); ready(current, 2, 0, 5);
      expect(call(meeting, 'authority')).toMatchObject({ kind: 'ready', generation: 2 });
      current.receive({ players: { generation: 2, sequence: 5, players: [PUBLIC_PEER] } });
      const accepted = view(meeting);
      const peers = meeting.others();
      for (const bytes of [new Uint8Array([0]), new Uint8Array(4097)]) current.raw(bytes);
      current.receive({ ownerSnapshot: { ...SNAPSHOT, generation: 2, sequence: 4, gameTimeMs: 9_000_000 } });
      current.receive({ session: { ...AUTH_SESSION, generation: 2, sequence: 0, gameTimeMs: 8_000_000 } });
      old.receive({ ownerSnapshot: { ...SNAPSHOT, sequence: 99, gameTimeMs: 7_000_000 } });
      old.receive({ players: { generation: 1, sequence: 99, players: [] } });
      expect(view(meeting)).toEqual(accepted);
      expect(meeting.others()).toEqual(peers);
      expect(clock.totalMs()).toBe(480_000);
      expect(meeting.takeFives()).toEqual([]);
    } finally { meeting.destroy(); }
  });

  it('batches the latest binary presence and sends restored eligibility before a high five', () => {
    const { session: meeting, socket } = client();
    try {
      ready(socket);
      socket.receive({ players: { generation: 1, sequence: 1, players: [PUBLIC_PEER] } });
      meeting.here('club', ME, true);
      meeting.here('club', { ...ME, x: 0.6 });
      meeting.here('club', { ...ME, x: 0.7 });
      meeting.giveFive(7);
      vi.advanceTimersByTime(100);
      const messages = socket.messages();
      expect(messages.some((frame) => 'here' in frame)).toBe(false);
      expect(messages.filter((frame) => frame.intent !== undefined)).toMatchObject([{ intent: { generation: 1, request: 1, giveFive: { to: 7 } } }]);
      const sentCount = messages.length;
      meeting.here('club', { ...ME, x: 0.7 });
      vi.advanceTimersByTime(100);
      expect(socket.messages()).toHaveLength(sentCount);
    } finally { meeting.destroy(); }
  });

  it('uses bounded exponential retries and resets backoff after a valid invisible session', () => {
    AuthoritySocket.all = [];
    vi.stubGlobal('WebSocket', AuthoritySocket);
    const meeting = serverMeeting(new GameClock());
    try {
      call(meeting, 'initialize', APP_SEED);
      meeting.start();
      expect(AuthoritySocket.all).toHaveLength(1);
      for (const [index, delay] of [1_000, 2_000, 4_000, 8_000, 16_000, 30_000, 30_000].entries()) {
        AuthoritySocket.all[index]?.close();
        vi.advanceTimersByTime(delay - 1);
        expect(AuthoritySocket.all).toHaveLength(index + 1);
        vi.advanceTimersByTime(1);
        expect(AuthoritySocket.all).toHaveLength(index + 2);
      }
      const last = AuthoritySocket.all.at(-1);
      assert(last !== undefined);
      last.open();
      ready(last);
      last.close();
      vi.advanceTimersByTime(1_000);
      expect(AuthoritySocket.all).toHaveLength(9);
    } finally { meeting.destroy(); }
  });

  it('caps silent shared interpolation at three seconds and falls back without ghost peers', () => {
    const { session: meeting, socket, clock } = client();
    try {
      socket.receive({ session: { ...AUTH_SESSION, gameTimeMs: 900_000 } });
      socket.receive({ ownerSnapshot: { ...SNAPSHOT, gameTimeMs: 900_000, resumeCredential: new Uint8Array(32).fill(7) } });
      socket.receive({ openResult: { status: 1, generation: 1, ownerSequence: 1 } });
      socket.receive({ players: { generation: 1, sequence: 1, players: [PUBLIC_PEER] } });
      expect(clock.shared()).toBe(true);
      vi.advanceTimersByTime(3_100);
      expect(clock.shared()).toBe(false);
      expect(clock.totalMs()).toBe(901_000);
      expect(clock.worldTime().elapsedMs).toBe(1_000);
      expect(meeting.others()).toEqual([]);
      expect(socket.readyState).toBe(AuthoritySocket.CLOSED);
      expect(call(meeting, 'authority')).toEqual({ kind: 'recovering' });
    } finally { meeting.destroy(); }
  });
});

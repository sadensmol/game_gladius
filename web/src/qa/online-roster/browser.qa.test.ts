import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { GameClock } from '../../game-clock';
import { serverMeeting } from '../../meet/meeting';
import { EPOCH, serverFrame } from '../shared-time/codec';
import { FakeSocket, openPage } from '../shared-time/fake-socket';
import { sentFrames } from './codec';

const SESSION = { epoch: EPOCH, sequence: 1, mode: 2, gameTimeMs: 480_000 };
const PAGE = { players: [{ id: 1, name: 'Nika' }], nextAfter: 1 };

beforeEach(() => {
  vi.useFakeTimers();
  openPage();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.clearAllTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('browser roster boundary', () => {
  it('publishes only the active name and accepts the requested binary page without changing time', () => {
    const clock = new GameClock();
    const browser = serverMeeting(clock);
    browser.setName('  Nika  ');
    expect(FakeSocket.all).toHaveLength(0);
    browser.start();
    const socket = FakeSocket.all[0];
    expect(socket).toBeDefined();
    if (!socket) return;
    socket.open();
    socket.receive({ session: SESSION });
    browser.requestRoster();
    const sent = sentFrames(socket.sent);
    expect(sent.filter((frame) => frame.profile !== undefined)).toEqual([{ version: 1, profile: { name: 'Nika' } }]);
    const requestId = sent.at(-1)?.rosterRequest?.requestId;
    expect(requestId).toBeGreaterThan(0);
    socket.receive({ roster: { requestId, players: PAGE.players, nextAfterId: 1 } });
    expect(browser.roster()).toEqual(PAGE);
    const before = clock.worldTime();
    browser.requestRoster(1);
    browser.requestRoster(1);
    const requests = sentFrames(socket.sent).flatMap((frame) => frame.rosterRequest ?? []);
    expect(requests).toHaveLength(2);
    expect(requests[1]).toMatchObject({ afterId: 1 });
    socket.receive({ roster: { requestId: requests[1]?.requestId, players: [{ id: 2 }] } });
    expect(browser.roster()).toEqual({ players: [{ id: 2 }] });
    expect(clock.worldTime()).toEqual(before);
    browser.destroy();
  });

  it('keeps the accepted page when stale duplicate oversized or malformed replies arrive', () => {
    const browser = serverMeeting();
    browser.start();
    const socket = FakeSocket.all[0];
    expect(socket).toBeDefined();
    if (!socket) return;
    socket.open();
    socket.receive({ session: SESSION });
    browser.requestRoster();
    const request = sentFrames(socket.sent).filter((frame) => frame.rosterRequest !== undefined).at(-1)?.rosterRequest;
    socket.receive({ roster: { requestId: request?.requestId ?? 1, players: PAGE.players, nextAfterId: 1 } });
    expect(browser.roster()).toEqual(PAGE);
    browser.requestRoster(1);
    const next = sentFrames(socket.sent).filter((frame) => frame.rosterRequest !== undefined).at(-1)?.rosterRequest;
    for (const roster of [
      { requestId: request?.requestId, players: [{ id: 8, name: 'stale' }] },
      { requestId: next?.requestId, players: [{ id: 2 }, { id: 2 }] },
      { requestId: next?.requestId, players: Array.from({ length: 21 }, (_, index) => ({ id: index + 2 })) },
      { requestId: next?.requestId, players: [{ id: '9007199254740992' }] },
      { requestId: next?.requestId, players: [{ id: 2, name: ' ' }] },
      { requestId: next?.requestId, players: [{ id: 2, name: '😀'.repeat(11) }] },
      { requestId: next?.requestId, players: [{ id: 2 }], nextAfterId: 1 },
    ]) {
      socket.receive({ roster });
      expect(browser.roster()).toEqual(PAGE);
    }
    for (const bytes of [new Uint8Array([0]), new Uint8Array(4097), new Uint8Array([8, 1, 194, 1, 2, 8, 0x80])]) {
      socket.receiveRaw(bytes);
      expect(browser.roster()).toEqual(PAGE);
    }
    socket.receive({ roster: { requestId: next?.requestId, players: [{ id: 2, name: 'Mariam' }] } });
    expect(browser.roster()).toEqual({ players: [{ id: 2, name: 'Mariam' }] });
    browser.destroy();
  });

  it('clears cached names on disconnect and rejects an old connection after reconnect', () => {
    const browser = serverMeeting();
    browser.setName('Nika');
    browser.start();
    const old = FakeSocket.all[0];
    expect(old).toBeDefined();
    if (!old) return;
    old.open();
    old.receive({ session: SESSION });
    browser.requestRoster();
    const request = sentFrames(old.sent).filter((frame) => frame.rosterRequest !== undefined).at(-1)?.rosterRequest;
    old.receive({ roster: { requestId: request?.requestId ?? 1, players: PAGE.players } });
    expect(browser.roster()).toEqual({ players: PAGE.players });
    old.close();
    expect(browser.roster()).toBeUndefined();
    vi.advanceTimersByTime(1_000);
    const current = FakeSocket.all[1];
    expect(current).toBeDefined();
    if (!current) return;
    current.open();
    current.receive({ session: SESSION });
    const sent = sentFrames(current.sent);
    expect(sent.filter((frame) => frame.profile !== undefined)).toEqual([{ version: 1, profile: { name: 'Nika' } }]);
    browser.requestRoster();
    const next = sentFrames(current.sent).filter((frame) => frame.rosterRequest !== undefined).at(-1)?.rosterRequest;
    old.receiveRaw(serverFrame({ roster: { requestId: next?.requestId, players: [{ id: 99, name: 'ghost' }] } }));
    expect(browser.roster()).toBeUndefined();
    current.receive({ roster: { requestId: next?.requestId, players: [{ id: 2, name: 'Nika' }] } });
    expect(browser.roster()).toEqual({ players: [{ id: 2, name: 'Nika' }] });
    browser.stop();
    expect(browser.roster()).toBeUndefined();
    browser.destroy();
  });

  it('expires a withheld roster request on a live shared socket and accepts only its recovery response', () => {
    const browser = serverMeeting();
    browser.start();
    const socket = FakeSocket.all[0];
    expect(socket).toBeDefined();
    if (!socket) return;
    socket.open();
    socket.receive({ session: SESSION });
    browser.requestRoster();
    const initial = sentFrames(socket.sent).flatMap((frame) => frame.rosterRequest ?? []).at(-1);
    expect(initial, 'the live session must send the requested roster frame').toEqual(expect.objectContaining({ requestId: expect.any(Number) }));
    expect(initial?.requestId).toBeGreaterThan(0);
    socket.receive({ roster: { requestId: initial?.requestId, players: PAGE.players, nextAfterId: 1 } });
    expect(browser.roster()).toEqual(PAGE);
    browser.requestRoster(1);
    const expired = sentFrames(socket.sent).flatMap((frame) => frame.rosterRequest ?? []).at(-1);
    expect(expired?.requestId).toBeGreaterThan(initial?.requestId ?? 0);
    expect(expired?.afterId).toBe(1);
    let elapsed = 0;
    for (const [index, duration] of [1_000, 1_000, 900].entries()) {
      vi.advanceTimersByTime(duration);
      elapsed += duration;
      socket.receive({ session: { ...SESSION, sequence: index + 2, gameTimeMs: 480_000 + Math.floor(elapsed / 3) } });
    }
    vi.advanceTimersByTime(99);
    expect(browser.roster()).toEqual(PAGE);
    vi.advanceTimersByTime(1);
    expect(browser.roster()).toBeUndefined();
    expect(browser.session()?.mode).toBe('shared');
    expect(socket.readyState).toBe(FakeSocket.OPEN);
    expect(FakeSocket.all).toEqual([socket]);
    browser.requestRoster(1);
    const recovery = sentFrames(socket.sent).flatMap((frame) => frame.rosterRequest ?? []).at(-1);
    expect(recovery?.requestId).toBeGreaterThan(expired?.requestId ?? 0);
    expect(recovery?.afterId).toBe(1);
    socket.receive({ roster: { requestId: expired?.requestId, players: [{ id: 2, name: 'Late' }] } });
    expect(browser.roster()).toBeUndefined();
    socket.receive({ roster: { requestId: recovery?.requestId, players: [{ id: 2, name: 'Mariam' }] } });
    expect(browser.roster()).toEqual({ players: [{ id: 2, name: 'Mariam' }] });
    socket.receive({ roster: { requestId: expired?.requestId, players: [{ id: 2, name: 'Late' }] } });
    expect(browser.roster()).toEqual({ players: [{ id: 2, name: 'Mariam' }] });
    expect(socket.readyState).toBe(FakeSocket.OPEN);
    expect(FakeSocket.all).toEqual([socket]);
    browser.destroy();
  });
});

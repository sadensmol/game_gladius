import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { FakeSocket, openPage } from '../qa/together/fake-server';
import { serverMeeting } from './meeting';
import type { OtherPlayer, SharedCharacter } from './wire';

const ME: SharedCharacter = { x: 0.5, pose: 'stand', gender: 'girl', age: 8, kimono: 'black' };
const PEER: OtherPlayer = { ...ME, id: 7 };

beforeEach(() => {
  vi.useFakeTimers();
  openPage('https://game.test/');
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it.each(['another place', 'the same place after leaving'])('rejects snapshots from a previous entry into %s', (transition) => {
  const meeting = serverMeeting();
  meeting.here('samgori', ME);
  const socket = FakeSocket.all[0];
  expect(socket).toBeDefined();
  if (socket === undefined) return;
  socket.open();
  socket.receive({ type: 'players', players: [PEER] });
  expect(meeting.others()).toEqual([PEER]);

  if (transition === 'another place') {
    meeting.here('firstTrain', ME);
  } else {
    meeting.away();
    meeting.here('samgori', ME);
  }
  socket.receive({ type: 'players', players: [PEER] });
  expect(meeting.others(), 'old snapshot before the new presence flushes').toEqual([]);
  vi.advanceTimersByTime(100);
  socket.receive({ type: 'players', entry: 1, players: [PEER] });
  expect(meeting.others(), 'the current entry').toEqual([PEER]);
  socket.receive({ type: 'players', players: [] });
  socket.receive({ type: 'five', from: PEER.id });
  expect(meeting.others(), 'old empty snapshot after the new presence').toEqual([PEER]);
  expect(meeting.takeFives(), 'old high five').toEqual([]);
});

it('ignores delayed events from a replaced connection', () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const meeting = serverMeeting();
  meeting.here('samgori', ME);
  const old = FakeSocket.all[0];
  expect(old).toBeDefined();
  if (old === undefined) return;
  old.open();
  old.drop();
  vi.advanceTimersByTime(1000);
  const current = FakeSocket.all[1];
  expect(current).toBeDefined();
  if (current === undefined) return;
  current.open();
  current.receive({ type: 'players', players: [PEER] });
  old.receive({ type: 'players', players: [] });
  old.receive({ type: 'five', from: PEER.id });
  expect(meeting.others()).toEqual([PEER]);
  expect(meeting.takeFives()).toEqual([]);
});

import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { FakeSocket, openPage } from '../qa/together/fake-server';
import { FakeSocket as BinarySocket, openPage as openBinaryPage } from '../qa/shared-time/fake-socket';
import { CHARACTER, EPOCH } from '../qa/shared-time/codec';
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

it('waits for membership before applying an early current-entry snapshot', () => {
  openBinaryPage();
  const meeting = serverMeeting();
  meeting.here('club', ME);
  const socket = BinarySocket.all[0];
  expect(socket).toBeDefined();
  if (socket === undefined) return;
  socket.open();
  socket.receive({ players: { players: [{ id: PEER.id, character: CHARACTER }] } });
  expect(meeting.others()).toEqual([]);
  socket.receive({ session: { epoch: EPOCH, sequence: 1, mode: 2, gameTimeMs: 480000 } });
  expect(meeting.others()).toEqual([{ ...PEER, x: 0.5 }]);
  meeting.stop();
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

it('projects only busy eligibility metadata and rejects high fives until both participants are free', () => {
  const meeting = serverMeeting();
  const character = { ...ME, name: 'Private', lesson: 'Private lesson' };
  meeting.here('club', character, true);
  const socket = FakeSocket.all[0];
  expect(socket).toBeDefined();
  if (socket === undefined) return;
  socket.open();
  expect(JSON.parse(socket.sent.at(-1) ?? '{}')).toEqual({ type: 'here', place: 'club', ...ME, busy: true });
  socket.receive({ type: 'players', players: [PEER] });
  socket.receive({ type: 'five', from: PEER.id });
  const before = socket.sent.length;
  meeting.giveFive(PEER.id);
  expect(socket.sent).toHaveLength(before);
  expect(meeting.takeFives()).toEqual([]);
  meeting.here('club', ME, false);
  vi.advanceTimersByTime(100);
  expect(JSON.parse(socket.sent.at(-1) ?? '{}')).toEqual({ type: 'here', place: 'club', ...ME });
  socket.receive({ type: 'players', players: [{ ...PEER, busy: true }] });
  socket.receive({ type: 'five', from: PEER.id });
  const whilePeerBusy = socket.sent.length;
  meeting.giveFive(PEER.id);
  expect(socket.sent).toHaveLength(whilePeerBusy);
  expect(meeting.takeFives()).toEqual([]);
  socket.receive({ type: 'players', players: [PEER] });
  meeting.giveFive(PEER.id);
  expect(JSON.parse(socket.sent.at(-1) ?? '{}')).toEqual({ type: 'five', to: PEER.id });
  socket.receive({ type: 'five', from: PEER.id });
  expect(meeting.takeFives()).toEqual([PEER.id]);
});

it('sends restored eligibility before a high five requested during the presence batching interval', () => {
  const meeting = serverMeeting();
  meeting.here('club', ME, true);
  const socket = FakeSocket.all[0];
  expect(socket).toBeDefined();
  if (socket === undefined) return;
  socket.open();
  socket.receive({ type: 'players', players: [PEER] });
  meeting.here('club', ME, false);
  meeting.giveFive(PEER.id);
  expect(socket.sent, 'the server still knows this participant as busy').toHaveLength(1);
  vi.advanceTimersByTime(100);
  expect(socket.sent.slice(-2).map((text) => JSON.parse(text))).toEqual([
    { type: 'here', place: 'club', ...ME },
    { type: 'five', to: PEER.id },
  ]);
});

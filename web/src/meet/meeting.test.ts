import { afterEach, assert, beforeEach, expect, it, vi } from 'vitest';

import { encode } from '../qa/tech-156/authority-codec';
import { AuthoritySocket, client, PUBLIC_PEER, ready, SNAPSHOT } from '../qa/tech-156/authority-client';
import type { GameplayProfile } from './gameplay';
import type { SharedCharacter } from './wire';

const ME: SharedCharacter = { x: 0.5, pose: 'stand', gender: 'girl', age: 8, kimono: 'black' };

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.clearAllTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

it('waits for membership before applying an early current-entry snapshot', () => {
  const { session: meeting, socket } = client();
  try {
    socket.receive({ players: { generation: 1, sequence: 1, players: [PUBLIC_PEER] } });
    expect(meeting.others()).toEqual([]);
    ready(socket);
    socket.receive({ players: { generation: 1, sequence: 2, players: [PUBLIC_PEER] } });
    expect(meeting.others()).toMatchObject([{ id: 7, x: 0.25 }]);
    meeting.stop();
  } finally { meeting.destroy(); }
});

it.each(['another place', 'the same place after leaving'])('rejects snapshots from a previous entry into %s', (transition) => {
  const { session: meeting, socket } = client();
  try {
    ready(socket);
    socket.receive({ players: { generation: 1, sequence: 1, entry: 0, players: [PUBLIC_PEER] } });
    expect(meeting.others()).toMatchObject([{ id: 7, x: 0.25 }]);

    if (transition === 'another place') {
      socket.receive({ ownerSnapshot: { ...SNAPSHOT, sequence: 2, entry: 1 } });
    } else {
      meeting.away();
      socket.receive({ ownerSnapshot: { ...SNAPSHOT, sequence: 2, entry: 1 } });
      meeting.here('samgori', ME);
    }
    socket.receive({ players: { generation: 1, sequence: 2, entry: 0, players: [PUBLIC_PEER] } });
    expect(meeting.others(), 'old snapshot before the new entry arrives').toEqual([]);
    socket.receive({ players: { generation: 1, sequence: 3, entry: 1, players: [PUBLIC_PEER] } });
    expect(meeting.others(), 'the current entry').toMatchObject([{ id: 7, x: 0.25 }]);
    socket.receive({ players: { generation: 1, sequence: 4, entry: 0, players: [] } });
    socket.receive({ five: { generation: 1, publicSequence: 4, entry: 0, from: 7 } });
    expect(meeting.others(), 'old empty snapshot after the new entry').toMatchObject([{ id: 7, x: 0.25 }]);
    expect(meeting.takeFives(), 'old high five').toEqual([]);
  } finally { meeting.destroy(); }
});

it('ignores delayed events from a replaced connection', () => {
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const { session: meeting, socket: old } = client();
  try {
    ready(old);
    old.close();
    vi.advanceTimersByTime(1000);
    const current = AuthoritySocket.all[1];
    assert(current !== undefined);
    current.open();
    ready(current, 2, 0, 5);
    current.receive({ players: { generation: 2, sequence: 1, players: [PUBLIC_PEER] } });
    old.receive({ players: { generation: 1, sequence: 99, players: [] } });
    old.receive({ five: { generation: 1, publicSequence: 99, from: 7 } });
    expect(meeting.others()).toMatchObject([{ id: 7, x: 0.25 }]);
    expect(meeting.takeFives()).toEqual([]);
  } finally { meeting.destroy(); }
});

it('projects only busy eligibility metadata and rejects high fives until both participants are free', () => {
  const { session: meeting, socket } = client();
  try {
    ready(socket);
    const beforeIntent = socket.sent.length;
    const pollutedProfile = {
      gender: 'girl', age: 8, kimono: 'black', belt: 'white', homeStop: 'varketili', floor: 1,
      name: 'Private', lesson: 'Private lesson',
    } as unknown as GameplayProfile;
    expect(meeting.sendIntent({ kind: 'edit-profile', profile: pollutedProfile })).toBe(1);
    expect(socket.sent).toHaveLength(beforeIntent + 1);
    expect(socket.messages().at(-1)?.intent).toMatchObject({
      generation: 1, request: 1,
      editProfile: { profile: { gender: 1, age: 8, kimono: 'black', belt: 2, homeStop: 'varketili', floor: 1 } },
    });
    expect(socket.sent.every((bytes) => !new TextDecoder().decode(bytes).includes('Private'))).toBe(true);
    expect(socket.messages().some((frame) => 'here' in frame)).toBe(false);
    socket.receive({ ownerSnapshot: { ...SNAPSHOT, sequence: 2, appliedRequest: 1 } });
    socket.receive({ intentResult: { generation: 1, request: 1, status: 1, ownerSequence: 2 } });

    const secret = new TextEncoder().encode('Private lesson');
    const busyFrame = encode('Server', { players: { generation: 1, sequence: 1, players: [{ ...PUBLIC_PEER, character: { ...PUBLIC_PEER.character, busy: true } }] } });
    socket.raw(Uint8Array.from([...busyFrame, 0xa2, 0x06, secret.length, ...secret]));
    expect(meeting.others()).toEqual([{ id: 7, x: 0.25, pose: 'stand', gender: 'girl', age: 30, kimono: 'black', belt: 'white', busy: true }]);
    socket.receive({ five: { generation: 1, publicSequence: 1, from: 7 } });
    const whilePeerBusy = socket.sent.length;
    meeting.giveFive(7);
    expect(socket.sent).toHaveLength(whilePeerBusy);
    expect(meeting.takeFives()).toEqual([]);
    socket.receive({ players: { generation: 1, sequence: 2, players: [PUBLIC_PEER] } });
    meeting.giveFive(7);
    expect(socket.messages().at(-1)?.intent).toMatchObject({ generation: 1, request: 2, giveFive: { to: 7 } });
    socket.receive({ five: { generation: 1, publicSequence: 2, from: 7 } });
    expect(meeting.takeFives()).toEqual([7]);
  } finally { meeting.destroy(); }
});

it('sends restored eligibility before a high five requested during the presence batching interval', () => {
  const { session: meeting, socket } = client();
  try {
    ready(socket);
    socket.receive({ players: { generation: 1, sequence: 1, players: [{ ...PUBLIC_PEER, character: { ...PUBLIC_PEER.character, busy: true } }] } });
    const before = socket.sent.length;
    meeting.giveFive(7);
    expect(socket.sent, 'busy peer refuses high five').toHaveLength(before);
    socket.receive({ players: { generation: 1, sequence: 2, players: [PUBLIC_PEER] } });
    meeting.giveFive(7);
    expect(socket.messages().filter((frame) => frame.intent !== undefined)).toMatchObject([{ intent: { generation: 1, request: 1, giveFive: { to: 7 } } }]);
  } finally { meeting.destroy(); }
});

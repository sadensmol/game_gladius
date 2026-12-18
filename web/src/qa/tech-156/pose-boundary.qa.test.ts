import { afterEach, describe, expect, it, vi } from 'vitest';

import { canHighFive } from '../../meet/meeting';
import { decodeServerMessage, encodePlayerMessage } from '../../meet/wire';
import { CHARACTER, CLIENT, frame, read, SERVER } from './pose-codec';
import { call, client, PUBLIC_PEER, ready } from './authority-client';
import { badPublicSeat } from './authority-codec';

afterEach(() => { vi.clearAllTimers(); vi.useRealTimers(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

describe('seated binary boundary', () => {
  it('maps sitting and its exact seat in both binary directions', () => {
    const sent = Reflect.apply(encodePlayerMessage, undefined, [{
      type: 'here', place: 'firstTrain', entry: 3, x: 0.25, pose: 'sit', seat: 'seat1',
      gender: 'girl', age: 8, kimono: 'black', belt: 'white',
    }]);
    expect(sent.length).toBeGreaterThan(0);
    expect(read(sent, CLIENT).here).toMatchObject({ entry: 3, character: { pose: 4, seat: 1 } });
    expect(decodeServerMessage(frame(SERVER, { players: { entry: 3, players: [{ id: 7, character: { ...CHARACTER, pose: 4, seat: 1 } }] } })))
      .toMatchObject({ type: 'players', entry: 3, players: [{ id: 7, pose: 'sit', seat: 'seat1' }] });
  });

  it('refuses high fives for sitting even without a busy flag', () => {
    expect(Reflect.apply(canHighFive, undefined, [{ pose: 'sit', seat: 'seat4', busy: false }])).toBe(false);
  });

  it('preserves the accepted browser snapshot after inconsistent and malformed seated updates', () => {
    vi.useFakeTimers();
    const { session: meeting, socket } = client();
    try {
      ready(socket);
      expect(call(meeting, 'authority')).toMatchObject({ kind: 'ready', generation: 1 });
      socket.receive({ players: { generation: 1, sequence: 1, players: [PUBLIC_PEER] } });
      const accepted = [{ id: 7, x: 0.25, pose: 'stand', gender: 'girl', age: 30, kimono: 'black', belt: 'white' }];
      expect(meeting.others()).toEqual(accepted);
      let sequence = 2;
      for (const character of [
        { ...PUBLIC_PEER.character, pose: 4 }, { ...PUBLIC_PEER.character, pose: 4, seat: 0 },
        { ...PUBLIC_PEER.character, pose: 4, seat: 99 }, { ...PUBLIC_PEER.character, pose: 4, seat: 1, pushUpMs: 1 },
        { ...PUBLIC_PEER.character, x: 0.9, seat: 1 }, { ...PUBLIC_PEER.character, pose: 99, seat: 1 },
      ]) {
        socket.receive({ players: { generation: 1, sequence: sequence++, players: [PUBLIC_PEER] } });
        socket.receive({ players: { generation: 1, sequence: sequence++, players: [{ id: 7, character }] } });
        expect.soft(meeting.others(), JSON.stringify(character)).toEqual(accepted);
      }
      for (const extra of [[72, 1, 72, 1], [74, 1, 1]]) {
        socket.raw(badPublicSeat(sequence++, extra));
        expect.soft(meeting.others(), `seat bytes ${extra.join(',')}`).toEqual(accepted);
      }
    } finally { meeting.destroy(); }
  });
});

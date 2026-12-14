import { afterEach, assert, describe, expect, it, vi } from 'vitest';

import { canHighFive, serverMeeting } from '../../meet/meeting';
import { decodeServerMessage, encodePlayerMessage } from '../../meet/wire';
import { FakeSocket, openPage } from '../shared-time/fake-socket';
import { CHARACTER, CLIENT, EPOCH, frame, malformedSeatFrame, read, SERVER } from './pose-codec';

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
    openPage();
    const meeting = serverMeeting();
    meeting.here('firstTrain', { x: 0.25, pose: 'stand', gender: 'girl', age: 8, kimono: 'black' });
    const socket = FakeSocket.all[0];
    assert(socket !== undefined);
    socket.open();
    socket.receive({ session: { epoch: EPOCH, sequence: 1, mode: 2, gameTimeMs: 480_000 } });
    socket.receiveRaw(frame(SERVER, { players: { players: [{ id: 7, character: CHARACTER }] } }));
    const accepted = [{ id: 7, x: 0.25, pose: 'stand', gender: 'girl', age: 8, kimono: 'black', belt: 'white' }];
    expect(meeting.others()).toEqual(accepted);
    try {
      for (const character of [
        { ...CHARACTER, pose: 4 }, { ...CHARACTER, pose: 4, seat: 0 },
        { ...CHARACTER, pose: 4, seat: 99 }, { ...CHARACTER, pose: 4, seat: 1, pushUpMs: 1 },
        { ...CHARACTER, x: 0.9, seat: 1 }, { ...CHARACTER, pose: 99, seat: 1 },
      ]) {
        socket.receiveRaw(frame(SERVER, { players: { players: [{ id: 7, character: CHARACTER }] } }));
        socket.receiveRaw(frame(SERVER, { players: { players: [{ id: 7, character }] } }));
        expect.soft(meeting.others(), JSON.stringify(character)).toEqual(accepted);
      }
      for (const extra of [[72, 1, 72, 1], [74, 1, 1]]) {
        socket.receiveRaw(frame(SERVER, { players: { players: [{ id: 7, character: CHARACTER }] } }));
        socket.receiveRaw(malformedSeatFrame('server', extra));
        expect.soft(meeting.others(), `seat bytes ${extra.join(',')}`).toEqual(accepted);
      }
    } finally { meeting.destroy(); }
  });
});

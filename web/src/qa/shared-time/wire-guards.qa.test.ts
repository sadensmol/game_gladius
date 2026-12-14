import { describe, expect, it } from 'vitest';

import { decodeServerMessage, encodePlayerMessage, type PlayerMessage } from '../../meet/wire';
import { CHARACTER, CLIENT, EPOCH, readFrame, serverFrame } from './codec';

describe('binary application boundary', () => {
  it('encodes all selected belts as standard protobuf and strips private metadata', () => {
    for (const [belt, number] of [['none', 1], ['white', 2], ['grey-white', 3]] as const) {
      const message = {
        type: 'here', place: 'club', entry: 7, x: 0.5, pose: 'stand', gender: 'girl', age: 8, kimono: 'black', belt,
        name: 'Private child', petName: 'Private pet', lesson: 'Private lesson',
      } as const;
      const bytes = encodePlayerMessage(message);
      expect(bytes.length).toBeGreaterThan(0);
      expect(bytes.length).toBeLessThanOrEqual(512);
      expect(readFrame(bytes, CLIENT)).toEqual({ version: 1, here: { place: 'club', entry: 7, character: { ...CHARACTER, belt: number } } });
      expect(new TextDecoder().decode(bytes)).not.toContain('Private');
    }
  });

  it('encodes membership controls and decodes a standard independently encoded session', () => {
    const controls: readonly PlayerMessage[] = [
      { type: 'join', soloTimeMs: 480_000 }, { type: 'solo-clock', gameTimeMs: 481_000 }, { type: 'away' }, { type: 'five', to: 7 },
    ];
    const expected = [
      { version: 1, join: { soloTimeMs: 480_000 } }, { version: 1, soloClock: { gameTimeMs: 481_000 } },
      { version: 1, away: {} }, { version: 1, five: { to: 7 } },
    ];
    for (const [index, message] of controls.entries()) {
      const bytes = encodePlayerMessage(message);
      expect(bytes.length).toBeGreaterThan(0);
      expect(readFrame(bytes, CLIENT)).toEqual(expected[index]);
    }
    expect(decodeServerMessage(serverFrame({ session: { epoch: EPOCH, sequence: 1, mode: 2, gameTimeMs: 480_000 } })))
      .toEqual({ type: 'session', epoch: EPOCH, sequence: 1, mode: 'shared', gameTimeMs: 480_000 });
  });

  it('keeps known selections and treats absent unspecified and unknown optional server belts as unknown', () => {
    for (const [wireBelt, selected] of [[1, 'none'], [2, 'white'], [3, 'grey-white'], [undefined, undefined], [0, undefined], [99, undefined]] as const) {
      const character = { ...CHARACTER, ...(wireBelt === undefined ? {} : { belt: wireBelt }) };
      expect(decodeServerMessage(serverFrame({ players: { entry: 7, players: [{ id: 9, character }] } }))).toEqual({
        type: 'players', entry: 7, players: [{ id: 9, x: 0.5, pose: 'stand', gender: 'girl', age: 8, kimono: 'black', ...(selected === undefined ? {} : { belt: selected }) }],
      });
    }
  });

  it('reads a bounded maximum seven-peer frame with progress and busy metadata', () => {
    const players = Array.from({ length: 7 }, (_, index) => ({
      id: Number.MAX_SAFE_INTEGER - index,
      character: { ...CHARACTER, x: 1, age: 50, pose: 3, pushUpMs: 600, busy: true, belt: 3 },
    }));
    const bytes = serverFrame({ players: { entry: Number.MAX_SAFE_INTEGER, players } });
    expect(bytes.length).toBeLessThanOrEqual(4096);
    const result = decodeServerMessage(bytes);
    expect(result).toMatchObject({ type: 'players', entry: Number.MAX_SAFE_INTEGER });
    if (result?.type !== 'players') return;
    expect(result.players).toHaveLength(7);
    expect(result.players.map(({ id, pushUpMs, busy, belt }) => ({ id, pushUpMs, busy, belt }))).toEqual(
      players.map(({ id }) => ({ id, pushUpMs: 600, busy: true, belt: 'grey-white' })),
    );
  });
});

import { describe, expect, it } from 'vitest';
import protobuf from 'protobufjs';

import samples from '../../meet/wire-samples.json';
import { type PlayerMessage, decodeServerMessage, encodePlayerMessage } from '../../meet/wire';
import { encodeServerFixture, decodeClientFixture } from './binary-fixtures';

const RIGHT = { type: 'players', players: [{ id: 7, x: 0.42, pose: 'stand', gender: 'girl', age: 8, kimono: 'black' }] };
const EIGHTH = 'the eighth player goes';
const UNKNOWN_CHARACTER_FIELD = 'a field that the game does not know goes';
const EXTENDED_SERVER = protobuf.parse(`syntax = "proto3";
  message Character {
    optional double x = 1;
    uint32 pose = 2;
    uint32 gender = 3;
    uint32 age = 4;
    string kimono = 5;
    string name = 20;
  }
  message OtherPlayer { uint64 id = 1; Character character = 2; }
  message Players { uint64 entry = 1; repeated OtherPlayer players = 2; }
  message ServerFrame { uint32 version = 1; Players players = 3; }
`).root.lookupType('ServerFrame');

describe('a message from the server', () => {
  it('is read when it is right (TECH-129 together AC24)', () => {
    for (const { name, message } of samples.fromServer.right) {
      const expected = { ...message, ...('players' in message ? { players: (message.players ?? []).map((player) => {
        if ('busy' in player) {
          const { busy, ...rest } = player;
          return busy === true ? { ...rest, busy } : rest;
        }
        return player;
      }) } : {}) };
      expect(decodeServerMessage(encodeServerFixture(message)), name).toEqual(expected);
    }
  });

  it('loses each wrong player and each unknown field (TECH-129 together AC24)', () => {
    for (const { name, text, message } of samples.fromServer.repaired) {
      if (name !== EIGHTH) {
        const bytes = name === UNKNOWN_CHARACTER_FIELD
          ? EXTENDED_SERVER.encode({ version: 1, players: { players: [{ id: 7,
            character: { x: 0.42, pose: 1, gender: 1, age: 8, kimono: 'black', name: 'Nika' } }] } }).finish()
          : encodeServerFixture(text);
        if (name === UNKNOWN_CHARACTER_FIELD) {
          const extended = EXTENDED_SERVER.toObject(EXTENDED_SERVER.decode(bytes));
          expect(extended.players.players[0].character.name, 'the received bytes contain the nested private field').toBe('Nika');
        }
        const decoded = decodeServerMessage(bytes);
        expect(decoded, name).toEqual(name === UNKNOWN_CHARACTER_FIELD ? RIGHT : bytes[0] === 0 ? undefined : message);
        if (name === UNKNOWN_CHARACTER_FIELD) expect(JSON.stringify(decoded)).not.toContain('Nika');
      }
    }
  });

  it('is refused when it is wrong, and the next right one is read (TECH-129 together AC24)', () => {
    for (const { name, text } of samples.fromServer.wrong) {
      expect(decodeServerMessage(encodeServerFixture(text)), name).toBeUndefined();
      expect(decodeServerMessage(encodeServerFixture(RIGHT)), `after "${name}"`).toEqual(RIGHT);
    }
  });

  it('shows at most seven other players (TECH-129 together AC25)', () => {
    const eight = samples.fromServer.repaired.find(({ name }) => name === EIGHTH);
    expect(eight, EIGHTH).toBeDefined();
    const message = decodeServerMessage(encodeServerFixture(eight?.text ?? ''));
    expect(message, 'the read message').toEqual(eight?.message);
    expect(message?.type === 'players' ? message.players : [], 'the players').toHaveLength(7);
  });
});

describe('a message to the server', () => {
  it('has exactly the allowed fields (TECH-129 together AC24)', () => {
    for (const { name, message } of samples.fromPlayer.right) {
      const bytes = encodePlayerMessage(message as unknown as PlayerMessage);
      expect(bytes, name).toBeInstanceOf(Uint8Array);
      expect(bytes.length, name).toBeGreaterThan(0);
      expect(decodeClientFixture(bytes), name).toEqual(message);
    }
  });
});

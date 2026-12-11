import { describe, expect, it } from 'vitest';

import samples from '../../meet/wire-samples.json';
import { type PlayerMessage, readMessage, writeMessage } from '../../meet/wire';

const RIGHT = { type: 'players', players: [{ id: 7, x: 0.42, pose: 'stand', gender: 'girl', age: 8, kimono: 'black' }] };
const EIGHTH = 'the eighth player goes';

describe('a message from the server', () => {
  it('is read when it is right (TECH-129 together AC24)', () => {
    for (const { name, message } of samples.fromServer.right) {
      expect(readMessage(JSON.stringify(message)), name).toEqual(message);
    }
  });

  it('loses each wrong player and each unknown field (TECH-129 together AC24)', () => {
    for (const { name, text, message } of samples.fromServer.repaired) {
      if (name !== EIGHTH) {
        expect(readMessage(text), name).toEqual(message);
      }
    }
  });

  it('is refused when it is wrong, and the next right one is read (TECH-129 together AC24)', () => {
    for (const { name, text } of samples.fromServer.wrong) {
      expect(readMessage(text), name).toBeUndefined();
      expect(readMessage(JSON.stringify(RIGHT)), `after "${name}"`).toEqual(RIGHT);
    }
  });

  it('shows at most seven other players (TECH-129 together AC25)', () => {
    const eight = samples.fromServer.repaired.find(({ name }) => name === EIGHTH);
    expect(eight, EIGHTH).toBeDefined();
    const message = readMessage(eight?.text ?? '');
    expect(message, 'the read message').toEqual(eight?.message);
    expect(message?.type === 'players' ? message.players : [], 'the players').toHaveLength(7);
  });
});

describe('a message to the server', () => {
  it('has exactly the allowed fields (TECH-129 together AC24)', () => {
    for (const { name, message } of samples.fromPlayer.right) {
      const text = writeMessage(message as unknown as PlayerMessage);
      expect(text, name).toMatch(/^\{.*\}$/);
      expect(JSON.parse(text), name).toEqual(message);
    }
  });
});

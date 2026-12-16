import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import type { BootstrapSeed } from '../../meet/gameplay';
import { serverMeeting } from '../../meet/meeting';
import type { SharedCharacter } from '../../meet/wire';
import { AuthoritySocket, PUBLIC_PEER, ready } from '../tech-156/authority-client';

const APP_SEED: BootstrapSeed = {
  soloTimeMs: 480_000,
  profile: { gender: 'girl', age: 8, kimono: 'black', belt: 'white', homeStop: 'varketili', floor: 1 },
  inventory: { slots: [undefined, undefined, undefined, undefined] },
};

vi.mock('phaser', () => ({
  Loader: { Events: { COMPLETE: 'complete', FILE_COMPLETE: 'filecomplete' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const ME: SharedCharacter = { x: 0.42, pose: 'stand', gender: 'girl', age: 8, kimono: 'black' };

function openPage(url: string): void {
  AuthoritySocket.all = [];
  vi.stubGlobal('location', new URL(url));
  vi.stubGlobal('WebSocket', AuthoritySocket);
}

function connection(index: number): AuthoritySocket {
  const socket = AuthoritySocket.all[index];
  expect(AuthoritySocket.all.length, 'connections').toBe(index + 1);
  assert(socket !== undefined);
  return socket;
}

function connect(url = 'http://game.test:8080/') {
  openPage(url);
  const meeting = serverMeeting();
  meeting.initialize(APP_SEED);
  meeting.start();
  const socket = connection(0);
  socket.open();
  ready(socket);
  return { meeting, socket };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  openPage('http://game.test:8080/');
});

afterEach(() => {
  vi.clearAllTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('the connection of the players', () => {
  it('forgets the others when it is lost, and comes back by itself (TECH-129 together AC23)', () => {
    const { meeting, socket } = connect();
    try {
      expect(socket.url).toBe('ws://game.test:8080/meet');
      socket.receive({ players: { generation: 1, sequence: 1, players: [PUBLIC_PEER] } });
      expect(meeting.others(), 'the others').toMatchObject([{ id: 7, x: 0.25 }]);

      socket.close();
      expect(meeting.others(), 'the others without a connection').toEqual([]);

      vi.advanceTimersByTime(1_000);
      const next = connection(1);
      next.open();
      expect(next.messages()[0]).toMatchObject({ version: 2, openGame: { resume: { confirmedSequence: 1 } } });
      ready(next, 2, 0, 2);
      next.receive({ players: { generation: 2, sequence: 1, players: [PUBLIC_PEER] } });
      expect(meeting.others(), 'the others after the return').toMatchObject([{ id: 7, x: 0.25 }]);
    } finally { meeting.destroy(); }
  });

  it('tries again later and later when it is refused, with one warning (TECH-129 together AC23)', () => {
    const meeting = serverMeeting();
    try {
      meeting.initialize(APP_SEED);
      meeting.start();
      connection(0).close();
      for (const [index, seconds] of [1, 2, 4].entries()) {
        vi.advanceTimersByTime(1_000 * seconds - 300);
        connection(index);
        vi.advanceTimersByTime(600);
        connection(index + 1).close();
      }
      expect(meeting.others(), 'the others').toEqual([]);
      expect(meeting.authority()).toEqual({ kind: 'recovering' });
    } finally { meeting.destroy(); }
  });

  it('is a safe one for a safe page (TECH-129 together AC23)', () => {
    openPage('https://game.test/');
    const meeting = serverMeeting();
    try {
      meeting.initialize(APP_SEED);
      meeting.start();
      expect(connection(0).url).toBe('wss://game.test/meet');
    } finally { meeting.destroy(); }
  });
});

describe('a message of another player', () => {
  it('that is damaged changes nothing (TECH-129 together AC24)', () => {
    const { meeting, socket } = connect();
    try {
      socket.receive({ players: { generation: 1, sequence: 1, players: [PUBLIC_PEER] } });
      const expected = meeting.others();
      expect(expected, 'the others').toMatchObject([{ id: 7, x: 0.25 }]);
      for (const damaged of ['', 'players', 'null', '[]', '{"type":"players"}', '{"type":"chat","text":"hi"}', '{"type":"players","players":[{"id":7']) {
        socket.raw(new TextEncoder().encode(damaged));
        expect(meeting.others(), `the others after ${damaged}`).toEqual(expected);
      }
    } finally { meeting.destroy(); }
  });

  it('with a high five is told once (TECH-129 together AC22)', () => {
    const { meeting, socket } = connect();
    try {
      socket.receive({ players: { generation: 1, sequence: 1, players: [PUBLIC_PEER] } });
      socket.receive({ five: { generation: 1, publicSequence: 1, from: 7 } });
      expect(meeting.takeFives(), 'the first time').toEqual([7]);
      expect(meeting.takeFives(), 'the second time').toEqual([]);

      meeting.giveFive(7);
      expect(socket.messages().at(-1)?.intent, 'the high five sent').toMatchObject({ generation: 1, request: 1, giveFive: { to: 7 } });
    } finally { meeting.destroy(); }
  });
});

describe('the messages of this player', () => {
  it('hold only the place, the position, the movement and the look (TECH-129 together AC24)', () => {
    const { meeting, socket } = connect();
    try {
      const whole = { ...ME, name: 'Nika', petName: 'Rex', floor: 3, belt: 'white', homeStop: 'isani' };
      meeting.here('samgori', whole);
      for (const bytes of socket.sent) {
        const text = new TextDecoder().decode(bytes);
        expect(text).not.toContain('Nika');
        expect(text).not.toContain('Rex');
      }
      expect(socket.messages().some((frame) => 'here' in frame)).toBe(false);
    } finally { meeting.destroy(); }
  });
});

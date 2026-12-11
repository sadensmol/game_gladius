import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { type Meeting, serverMeeting } from '../../meet/meeting';
import type { SharedCharacter } from '../../meet/wire';
import { BOY_PLAYER } from './fake-meeting';
import { FakeSocket, openPage } from './fake-server';

vi.mock('phaser', () => ({
  Loader: { Events: { COMPLETE: 'complete', FILE_COMPLETE: 'filecomplete' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const ME: SharedCharacter = { x: 0.42, pose: 'stand', gender: 'girl', age: 8, kimono: 'black' };
const PLAYERS = { type: 'players', players: [BOY_PLAYER] };
// a message may wait for its turn
const TURN_MS = 200;

function connection(index: number): FakeSocket {
  const socket = FakeSocket.all[index];
  expect(FakeSocket.all.length, 'connections').toBe(index + 1);
  return socket ?? new FakeSocket('none');
}

function connect(meeting: Meeting): FakeSocket {
  meeting.here('samgori', ME);
  vi.advanceTimersByTime(TURN_MS);
  const socket = connection(0);
  socket.open();
  vi.advanceTimersByTime(TURN_MS);
  return socket;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  openPage('http://game.test:8080/');
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('the connection of the players', () => {
  it('forgets the others when it is lost, and comes back by itself (TECH-129 together AC23)', () => {
    const meeting = serverMeeting();
    const socket = connect(meeting);
    expect(socket.url).toBe('ws://game.test:8080/meet');
    socket.receive(PLAYERS);
    expect(meeting.others(), 'the others').toEqual([BOY_PLAYER]);

    socket.drop();
    expect(meeting.others(), 'the others without a connection').toEqual([]);

    vi.advanceTimersByTime(1_500);
    const next = connection(1);
    next.open();
    vi.advanceTimersByTime(TURN_MS);
    expect(next.sent.join(), 'the place after the return').toContain('"samgori"');
    next.receive(PLAYERS);
    expect(meeting.others(), 'the others after the return').toEqual([BOY_PLAYER]);
  });

  it('tries again later and later when it is refused, with one warning (TECH-129 together AC23)', () => {
    const meeting = serverMeeting();
    meeting.here('samgori', ME);
    vi.advanceTimersByTime(TURN_MS);
    connection(0).drop();
    for (const [index, seconds] of [1, 2, 4].entries()) {
      vi.advanceTimersByTime(1_000 * seconds - 300);
      connection(index);
      vi.advanceTimersByTime(600);
      connection(index + 1).drop();
    }
    expect(meeting.others(), 'the others').toEqual([]);
    expect(console.warn, 'warnings').toHaveBeenCalledTimes(1);
  });

  it('is a safe one for a safe page (TECH-129 together AC23)', () => {
    openPage('https://game.test/');
    serverMeeting().here('samgori', ME);
    vi.advanceTimersByTime(TURN_MS);
    expect(connection(0).url).toBe('wss://game.test/meet');
  });
});

describe('a message of another player', () => {
  it('that is damaged changes nothing (TECH-129 together AC24)', () => {
    const meeting = serverMeeting();
    const socket = connect(meeting);
    socket.receive(PLAYERS);
    expect(meeting.others(), 'the others').toEqual([BOY_PLAYER]);
    for (const damaged of ['', 'players', 'null', '[]', '{"type":"players"}', '{"type":"chat","text":"hi"}', '{"type":"players","players":[{"id":7']) {
      socket.receive(damaged);
      expect(meeting.others(), `the others after ${damaged}`).toEqual([BOY_PLAYER]);
    }
  });

  it('with a high five is told once (TECH-129 together AC22)', () => {
    const meeting = serverMeeting();
    const socket = connect(meeting);
    socket.receive(PLAYERS);
    socket.receive({ type: 'five', from: BOY_PLAYER.id });
    expect(meeting.takeFives(), 'the first time').toEqual([BOY_PLAYER.id]);
    expect(meeting.takeFives(), 'the second time').toEqual([]);

    meeting.giveFive(BOY_PLAYER.id);
    vi.advanceTimersByTime(TURN_MS);
    expect(JSON.parse(socket.sent.at(-1) ?? '{}'), 'the high five sent').toEqual({ type: 'five', to: BOY_PLAYER.id });
  });
});

describe('the messages of this player', () => {
  it('hold only the place, the position, the movement and the look (TECH-129 together AC24)', () => {
    const meeting = serverMeeting();
    // the game could hand over the whole character
    const whole = { ...ME, name: 'Nika', petName: 'Rex', floor: 3, belt: 'white', homeStop: 'isani' };
    meeting.here('samgori', whole);
    vi.advanceTimersByTime(TURN_MS);
    connection(0).open();
    vi.advanceTimersByTime(TURN_MS);
    const [first = '{}'] = connection(0).sent;
    expect(JSON.parse(first)).toEqual({ type: 'here', place: 'samgori', ...ME });
  });
});

import { describe, expect, it } from 'vitest';
import {
  Backlog,
  CLOSING_GRACE_MS,
  SOCKET_BACKLOG_BYTES,
  STALLED_PER_CLIENT,
  TOTAL_BACKLOG_BYTES,
} from './backlog';

const socket = (bufferedAmount: number) => ({ bufferedAmount });

function clock() {
  let now = 0;
  return { now: () => now, pass: (ms: number) => (now += ms) };
}

function closingSockets(backlog: Backlog, client: string, count: number) {
  const sockets = Array.from({ length: count }, () => socket(SOCKET_BACKLOG_BYTES));
  for (const s of sockets) {
    backlog.track(s, client);
    backlog.closing(s);
  }
  return sockets;
}

describe('the output backlog of the game server', () => {
  it.each([
    { name: 'a socket whose client reads keeps its connection', queued: 4096, tooSlow: false },
    { name: 'a socket whose client stopped reading is cut off', queued: SOCKET_BACKLOG_BYTES + 1, tooSlow: true },
  ])('$name', ({ queued, tooSlow }) => {
    expect(new Backlog().tooSlow(socket(queued))).toBe(tooSlow);
  });

  it('never refuses a player because of one hundred open sockets at their own limit', () => {
    const backlog = new Backlog();
    for (let i = 0; i < 100; i++) backlog.track(socket(SOCKET_BACKLOG_BYTES), `player-${i}`);

    expect(backlog.admits('newcomer')).toBe(true);
  });

  it('refuses new players while closing sockets of many clients hold their output, for a bounded time only', () => {
    const time = clock();
    const backlog = new Backlog(time.now);
    const clients = Math.ceil(TOTAL_BACKLOG_BYTES / SOCKET_BACKLOG_BYTES / (STALLED_PER_CLIENT - 1)) + 1;
    for (let c = 0; c < clients; c++) closingSockets(backlog, `client-${c}`, STALLED_PER_CLIENT - 1);

    expect(backlog.admits('newcomer')).toBe(false);

    time.pass(CLOSING_GRACE_MS);
    expect(backlog.admits('newcomer')).toBe(true);
  });

  it('forgets a closing socket at once when it holds no output', () => {
    const backlog = new Backlog();
    const sockets = closingSockets(backlog, 'tab', STALLED_PER_CLIENT);
    expect(backlog.admits('tab')).toBe(false);

    for (const s of sockets) Object.assign(s, { bufferedAmount: 0 });
    expect(backlog.admits('tab')).toBe(true);
  });

  it('keeps out only the client whose closing sockets still hold output', () => {
    const time = clock();
    const backlog = new Backlog(time.now);
    closingSockets(backlog, 'stalled', STALLED_PER_CLIENT);
    time.pass(CLOSING_GRACE_MS);

    expect(backlog.admits('stalled')).toBe(false);
    expect(backlog.admits('player')).toBe(true);
  });

});

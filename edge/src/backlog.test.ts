import { describe, expect, it } from 'vitest';
import { Backlog, SOCKET_BACKLOG_BYTES, TOTAL_BACKLOG_BYTES } from './backlog';

const socket = (bufferedAmount: number) => ({ bufferedAmount });

describe('the output backlog of the game server', () => {
  it.each([
    { name: 'a socket whose client reads keeps its connection', queued: 4096, tooSlow: false },
    { name: 'a socket whose client stopped reading is cut off', queued: SOCKET_BACKLOG_BYTES + 1, tooSlow: true },
  ])('$name', ({ queued, tooSlow }) => {
    expect(new Backlog().tooSlow(socket(queued))).toBe(tooSlow);
  });

  it('refuses new connections while closing sockets still hold their output', () => {
    const backlog = new Backlog();
    const closing = Array.from({ length: Math.ceil(TOTAL_BACKLOG_BYTES / SOCKET_BACKLOG_BYTES) + 1 }, () => socket(SOCKET_BACKLOG_BYTES));
    closing.forEach((s) => backlog.track(s));

    expect(backlog.full()).toBe(true);

    closing.forEach((s) => backlog.forget(s));
    expect(backlog.full()).toBe(false);
  });
});

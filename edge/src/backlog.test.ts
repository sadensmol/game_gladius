import { describe, expect, it } from 'vitest';
import {
  ADDRESS_BACKLOG_BYTES,
  Backlog,
  CLOSING_GRACE_MS,
  HARD_BACKLOG_BYTES,
  SOCKET_BACKLOG_BYTES,
  SOFT_BACKLOG_BYTES,
  clientAddress,
} from './backlog';

const socket = (bufferedAmount: number) => ({ bufferedAmount });

function clock() {
  let now = 0;
  return { now: () => now, pass: (ms: number) => (now += ms) };
}

// closingSockets tracks sockets that were cut off at their own limit and still hold that output.
function closingSockets(backlog: Backlog, address: string, count: number) {
  const sockets = Array.from({ length: count }, () => socket(SOCKET_BACKLOG_BYTES));
  for (const s of sockets) {
    backlog.track(s, address);
    backlog.closing(s);
  }
  return sockets;
}

// enough tracks closing sockets over many addresses, each below its own address limit, until they queue `bytes`.
function closingOverAddresses(backlog: Backlog, bytes: number, prefix: string) {
  const perAddress = Math.floor(ADDRESS_BACKLOG_BYTES / SOCKET_BACKLOG_BYTES);
  const sockets = [];
  for (let a = 0; sockets.length * SOCKET_BACKLOG_BYTES <= bytes; a++) {
    sockets.push(...closingSockets(backlog, `${prefix}.${a}`, perAddress));
  }
  return sockets;
}

describe('the output budget of the game server', () => {
  it.each([
    { name: 'a socket whose client reads keeps its connection', queued: 4096, tooSlow: false },
    { name: 'a socket whose client stopped reading is cut off', queued: SOCKET_BACKLOG_BYTES + 1, tooSlow: true },
  ])('$name', ({ queued, tooSlow }) => {
    expect(new Backlog().tooSlow(socket(queued))).toBe(tooSlow);
  });

  it('never refuses a player because of one hundred open sockets at their own limit', () => {
    const backlog = new Backlog();
    for (let i = 0; i < 100; i++) backlog.track(socket(SOCKET_BACKLOG_BYTES), `10.0.0.${i}`);

    expect(backlog.admits('10.0.1.1')).toBe(true);
  });

  it('refuses an address with stalled sockets only until they expire, and lets other addresses in', () => {
    const time = clock();
    const backlog = new Backlog(time.now);
    closingSockets(backlog, '192.0.2.7', ADDRESS_BACKLOG_BYTES / SOCKET_BACKLOG_BYTES + 1);

    expect(backlog.admits('192.0.2.7')).toBe(false);
    expect(backlog.admits('192.0.2.8')).toBe(true);

    time.pass(CLOSING_GRACE_MS);
    expect(backlog.admits('192.0.2.7')).toBe(true);
  });

  it('counts an IPv6 client that changes its address inside its /64 as one address', () => {
    const backlog = new Backlog();
    const count = ADDRESS_BACKLOG_BYTES / SOCKET_BACKLOG_BYTES + 1;
    for (let i = 1; i <= count; i++) closingSockets(backlog, `2001:db8:1:2::${i.toString(16)}`, 1);

    expect(backlog.admits('2001:db8:1:2:aaaa:bbbb:cccc:dddd')).toBe(false);
    expect(backlog.admits('2001:db8:1:3::1')).toBe(true);
  });

  it('refuses new players while closing sockets of many addresses hold output, until they expire', () => {
    const time = clock();
    const backlog = new Backlog(time.now);
    closingOverAddresses(backlog, SOFT_BACKLOG_BYTES, '198.51');

    expect(backlog.admits('203.0.113.1')).toBe(false);

    time.pass(CLOSING_GRACE_MS);
    expect(backlog.admits('203.0.113.1')).toBe(true);
  });

  it('refuses new players while expired sockets still hold more than the hard cap, until the runtime lets them go', () => {
    const time = clock();
    const backlog = new Backlog(time.now);
    const held = closingOverAddresses(backlog, HARD_BACKLOG_BYTES, '198.51');
    time.pass(CLOSING_GRACE_MS);

    expect(backlog.admits('203.0.113.1')).toBe(false);

    for (const s of held.slice(0, held.length / 2)) backlog.forget(s);
    expect(backlog.admits('203.0.113.1')).toBe(true);
  });

  it('forgets a closing socket at once when it holds no output', () => {
    const backlog = new Backlog();
    const sockets = closingSockets(backlog, '192.0.2.7', ADDRESS_BACKLOG_BYTES / SOCKET_BACKLOG_BYTES + 1);
    expect(backlog.admits('192.0.2.7')).toBe(false);

    for (const s of sockets) Object.assign(s, { bufferedAmount: 0 });
    expect(backlog.admits('192.0.2.7')).toBe(true);
  });

  it.each([
    { address: '192.0.2.7', key: '192.0.2.7' },
    { address: '2001:db8:1:2::1', key: '2001:db8:1:2::/64' },
    { address: '2001:0DB8:0001:0002:ffff:0:0:1', key: '2001:db8:1:2::/64' },
    { address: '2001:db8::1', key: '2001:db8:0:0::/64' },
    { address: '::1', key: '0:0:0:0::/64' },
    { address: 'fe80::1%eth0', key: 'fe80:0:0:0::/64' },
    { address: '::ffff:192.0.2.7', key: '192.0.2.7' },
  ])('keys $address as $key', ({ address, key }) => {
    expect(clientAddress(address)).toBe(key);
  });
});

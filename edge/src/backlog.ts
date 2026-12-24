// The output budget of the game server. Every byte a socket queues belongs to that socket until the runtime reports
// its close or error, or the socket holds nothing. The runtime cannot end a closed socket whose peer keeps its
// connection open, so a closing socket stops counting against its address and the soft limit after a grace time;
// its bytes still count against the hard cap until the runtime lets them go.

export interface Outbound {
  readonly bufferedAmount: number;
}

// One socket may queue this much output that its client has not taken yet. The limit counts what the client leaves
// unread, not what it says, so a silent client that still reads its socket keeps its connection.
export const SOCKET_BACKLOG_BYTES = 128 * 1024;

// A closing socket counts against its address and the soft limit for this time only.
export const CLOSING_GRACE_MS = 10_000;

// New connections from one address wait while its open and closing sockets queue more than this.
export const ADDRESS_BACKLOG_BYTES = 1024 * 1024;

// New connections wait while open and closing sockets queue more than this. It is above 100 open sockets at their
// own limit, so only closing sockets fill it.
export const SOFT_BACKLOG_BYTES = 16 * 1024 * 1024;

// New connections wait while all sockets the runtime still holds queue more than this, expired ones too, so the
// queued output stays far below the 128 MB of the game server.
export const HARD_BACKLOG_BYTES = 32 * 1024 * 1024;

interface Entry {
  readonly address: string;
  closedAt: number | undefined;
}

// clientAddress keys a client by its address; an IPv6 client owns a whole /64, so it counts as one.
export function clientAddress(address: string): string {
  const plain = address.trim().toLowerCase().split('%')[0] ?? '';
  if (!plain.includes(':')) return plain;
  const mapped = /^::ffff:(\d{1,3}(?:\.\d{1,3}){3})$/.exec(plain);
  if (mapped?.[1] !== undefined) return mapped[1];
  const [head = '', tail = ''] = plain.split('::');
  const groups = (part: string): string[] =>
    part === '' ? [] : part.split(':').flatMap((g) => (g.includes('.') ? ['0', '0'] : [g]));
  const known = [...groups(head), ...groups(tail)];
  const full = plain.includes('::')
    ? [...groups(head), ...Array<string>(Math.max(0, 8 - known.length)).fill('0'), ...groups(tail)]
    : known;
  return `${full.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':')}::/64`;
}

export class Backlog {
  private readonly sockets = new Map<Outbound, Entry>();

  constructor(private readonly now: () => number = Date.now) {}

  track(socket: Outbound, address: string): void {
    this.sockets.set(socket, { address: clientAddress(address), closedAt: undefined });
  }

  closing(socket: Outbound): void {
    const entry = this.sockets.get(socket);
    if (entry !== undefined) entry.closedAt ??= this.now();
  }

  forget(socket: Outbound): void {
    this.sockets.delete(socket);
  }

  tooSlow(socket: Outbound): boolean {
    return socket.bufferedAmount > SOCKET_BACKLOG_BYTES;
  }

  admits(address: string): boolean {
    const key = clientAddress(address);
    const now = this.now();
    let held = 0;
    let soft = 0;
    let own = 0;
    for (const [socket, entry] of this.sockets) {
      const bytes = socket.bufferedAmount;
      if (entry.closedAt !== undefined && bytes === 0) {
        this.sockets.delete(socket);
        continue;
      }
      held += bytes;
      if (entry.closedAt !== undefined && now - entry.closedAt >= CLOSING_GRACE_MS) continue;
      soft += bytes;
      if (entry.address === key) own += bytes;
    }
    return held <= HARD_BACKLOG_BYTES && soft <= SOFT_BACKLOG_BYTES && own <= ADDRESS_BACKLOG_BYTES;
  }
}

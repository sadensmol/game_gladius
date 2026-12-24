export interface Outbound {
  readonly bufferedAmount: number;
}

// One socket may queue this much output that its client has not taken yet. The limit counts what the client leaves
// unread, not what it says, so a silent client that still reads its socket keeps its connection.
export const SOCKET_BACKLOG_BYTES = 128 * 1024;

// New connections wait while the queued output of all sockets passes this. It is above 100 open sockets at their own
// limit, so only closing sockets can fill it, and they count for CLOSING_GRACE_MS only.
export const TOTAL_BACKLOG_BYTES = 16 * 1024 * 1024;

// The runtime reports no close while a peer keeps its connection open and answers nothing, so a closing socket stops
// counting against other players after this time.
export const CLOSING_GRACE_MS = 10_000;

// A client may hold this many closing sockets that still queue output; past it only that client waits, so its
// memory stays bounded while other players still get in.
export const STALLED_PER_CLIENT = 4;

interface Entry {
  readonly client: string;
  closedAt: number | undefined;
}

export class Backlog {
  private readonly sockets = new Map<Outbound, Entry>();

  constructor(private readonly now: () => number = Date.now) {}

  track(socket: Outbound, client: string): void {
    this.sockets.set(socket, { client, closedAt: undefined });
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

  admits(client: string): boolean {
    const now = this.now();
    let total = 0;
    let stalled = 0;
    for (const [socket, entry] of this.sockets) {
      if (entry.closedAt !== undefined && socket.bufferedAmount === 0) {
        this.sockets.delete(socket);
        continue;
      }
      if (entry.closedAt === undefined || now - entry.closedAt < CLOSING_GRACE_MS) total += socket.bufferedAmount;
      if (entry.closedAt !== undefined && entry.client === client) stalled++;
    }
    return total <= TOTAL_BACKLOG_BYTES && stalled < STALLED_PER_CLIENT;
  }
}

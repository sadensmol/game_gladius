export interface Outbound {
  readonly bufferedAmount: number;
}

// One socket may queue this much output that its client has not taken yet. The limit counts what the client leaves
// unread, not what it says, so a silent client that still reads its socket keeps its connection.
export const SOCKET_BACKLOG_BYTES = 256 * 1024;

// New connections wait while all sockets together, closing ones included, queue more than this, so the queued output
// of up to 100 connections stays far below the 128 MB of the game server.
export const TOTAL_BACKLOG_BYTES = 8 * 1024 * 1024;

export class Backlog {
  private readonly sockets = new Set<Outbound>();

  track(socket: Outbound): void {
    this.sockets.add(socket);
  }

  forget(socket: Outbound): void {
    this.sockets.delete(socket);
  }

  tooSlow(socket: Outbound): boolean {
    return socket.bufferedAmount > SOCKET_BACKLOG_BYTES;
  }

  full(): boolean {
    let total = 0;
    for (const socket of this.sockets) total += socket.bufferedAmount;
    return total > TOTAL_BACKLOG_BYTES;
  }
}

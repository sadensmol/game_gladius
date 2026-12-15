import { vi } from 'vitest';
import { decodeClientFixture, encodeServerFixture, sessionFixture } from './binary-fixtures';

type Handler = (event: object) => void;

// a connection as in the browser: the test plays the server
export class FakeSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static all: FakeSocket[] = [];

  readonly url: string;
  readyState: number = FakeSocket.CONNECTING;
  binaryType = 'blob';
  readonly sent: string[] = [];
  onopen: Handler | null = null;
  onmessage: Handler | null = null;
  onclose: Handler | null = null;
  onerror: Handler | null = null;
  private listeners: { readonly event: string; readonly handler: Handler }[] = [];

  constructor(url: string | URL) {
    this.url = String(url);
    FakeSocket.all.push(this);
  }

  addEventListener(event: string, handler: Handler): void {
    this.listeners.push({ event, handler });
  }

  removeEventListener(event: string, handler: Handler): void {
    this.listeners = this.listeners.filter((listener) => listener.event !== event || listener.handler !== handler);
  }

  // as in the browser: too early is an error, too late is nothing
  send(bytes: Uint8Array): void {
    if (this.readyState === FakeSocket.CONNECTING) {
      throw new Error('InvalidStateError: the connection is not open yet');
    }
    if (this.readyState === FakeSocket.OPEN) {
      if (!(bytes instanceof Uint8Array)) throw new Error('expected a binary frame');
      const value = decodeClientFixture(bytes);
      if (value !== undefined) this.sent.push(JSON.stringify(value));
    }
  }

  close(): void {
    this.readyState = FakeSocket.CLOSED;
  }

  open(): void {
    this.readyState = FakeSocket.OPEN;
    this.fire('open', {});
    this.fire('message', { data: Uint8Array.from(sessionFixture()).buffer });
  }

  receive(message: unknown): void {
    this.fire('message', { data: Uint8Array.from(encodeServerFixture(message)).buffer });
  }

  // refused before open(), else lost
  drop(): void {
    this.readyState = FakeSocket.CLOSED;
    this.fire('error', {});
    this.fire('close', { code: 1006, reason: '', wasClean: false });
  }

  private fire(type: 'open' | 'message' | 'close' | 'error', own: object): void {
    const event = { type, target: this, ...own };
    this[`on${type}`]?.(event);
    for (const { handler } of this.listeners.filter(({ event: name }) => name === type)) {
      handler(event);
    }
  }
}

export function openPage(address: string): void {
  FakeSocket.all = [];
  vi.stubGlobal('WebSocket', FakeSocket);
  vi.stubGlobal('location', new URL(address));
}

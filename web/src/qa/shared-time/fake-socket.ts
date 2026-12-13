import { vi } from 'vitest';

import { CLIENT, type Frame, readFrame, serverFrame } from './codec';

export class FakeSocket extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static all: FakeSocket[] = [];
  readyState = FakeSocket.CONNECTING;
  binaryType = 'blob';
  readonly sent: unknown[] = [];

  constructor(readonly url: string) {
    super();
    FakeSocket.all.push(this);
  }

  send(value: unknown): void {
    if (this.readyState !== FakeSocket.OPEN) throw new DOMException('socket is not open', 'InvalidStateError');
    this.sent.push(value);
  }

  open(): void {
    this.readyState = FakeSocket.OPEN;
    this.dispatchEvent(new Event('open'));
  }

  receive(value: Record<string, unknown>): void {
    const bytes = serverFrame(value);
    this.dispatchEvent(new MessageEvent('message', { data: Uint8Array.from(bytes).buffer }));
  }

  receiveRaw(bytes: Uint8Array): void {
    this.dispatchEvent(new MessageEvent('message', { data: Uint8Array.from(bytes).buffer }));
  }

  close(): void {
    this.readyState = FakeSocket.CLOSED;
    this.dispatchEvent(new Event('close'));
  }

  messages(): Frame[] {
    return this.sent.flatMap((value) => {
      if (!(value instanceof Uint8Array) && !(value instanceof ArrayBuffer)) return [];
      return [readFrame(value instanceof Uint8Array ? value : new Uint8Array(value), CLIENT)];
    });
  }
}

export function openPage(): void {
  FakeSocket.all = [];
  vi.stubGlobal('location', new URL('https://game.test/'));
  vi.stubGlobal('WebSocket', FakeSocket);
}

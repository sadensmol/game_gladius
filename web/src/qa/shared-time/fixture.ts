import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { expect, vi } from 'vitest';

import { clientFrame, type Frame, readFrame, REPO } from './codec';

export class Peer {
  readonly socket: WebSocket;
  readonly frames: Frame[] = [];
  readonly bytes: Uint8Array[] = [];
  readonly errors: string[] = [];
  readonly opened: Promise<boolean>;
  closeCode: number | undefined;

  constructor(address: string) {
    this.socket = new WebSocket(address.replace('http:', 'ws:') + '/meet');
    this.socket.binaryType = 'arraybuffer';
    this.opened = new Promise((resolve) => {
      this.socket.addEventListener('open', () => resolve(true), { once: true });
      this.socket.addEventListener('error', () => resolve(false), { once: true });
      this.socket.addEventListener('close', () => resolve(false), { once: true });
    });
    this.socket.addEventListener('close', (event) => { this.closeCode = event.code; });
    this.socket.addEventListener('message', ({ data }: MessageEvent<unknown>) => {
      if (!(data instanceof ArrayBuffer)) {
        this.errors.push('nonbinary frame');
        return;
      }
      const bytes = new Uint8Array(data);
      this.bytes.push(bytes);
      try {
        this.frames.push(readFrame(bytes));
      } catch {
        this.errors.push('invalid protobuf');
      }
    });
  }

  send(value: Record<string, unknown>): void {
    this.socket.send(Uint8Array.from(clientFrame(value)));
  }

  latestSession(): Frame['session'] {
    return this.frames.filter((frame) => frame.session !== undefined).at(-1)?.session;
  }

  latestPlayers(): Frame['players'] {
    return this.frames.filter((frame) => frame.players !== undefined).at(-1)?.players;
  }
}

export class Fixture {
  readonly peers: Peer[] = [];
  address = '';
  private process: ChildProcessWithoutNullStreams | undefined;
  private exited: Promise<number | null> | undefined;
  private output = '';
  private errors = '';

  async start(): Promise<void> {
    const child = spawn('go', ['run', '-race', './web/src/qa/shared-time/server'], { cwd: REPO, detached: true });
    this.process = child;
    this.exited = new Promise((resolve) => child.once('exit', resolve));
    child.on('error', (error) => { this.errors += error.message; });
    child.stdout.on('data', (data: Buffer) => { this.output += data.toString(); });
    child.stderr.on('data', (data: Buffer) => { this.errors += data.toString(); });
    await vi.waitFor(() => expect(this.output.trim(), this.errors).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/), { timeout: 120_000, interval: 25 });
    this.address = this.output.trim();
  }

  async reset(): Promise<void> {
    expect((await fetch(`${this.address}/reset`, { method: 'POST' })).status).toBe(200);
  }

  async connect(): Promise<Peer> {
    const peer = new Peer(this.address);
    this.peers.push(peer);
    expect(await peer.opened, 'HandlerWithClock must upgrade a binary game session; the contract handler returns HTTP 404').toBe(true);
    return peer;
  }

  async advance(ms: number): Promise<void> {
    expect((await fetch(`${this.address}/advance?ms=${ms}`, { method: 'POST' })).status).toBe(200);
  }

  async clear(): Promise<void> {
    const peers = this.peers.splice(0);
    for (const peer of peers) {
      if (peer.socket.readyState === WebSocket.OPEN) peer.socket.close();
    }
    if (peers.length > 0) {
      await expect.poll(() => peers.every((peer) => peer.socket.readyState === WebSocket.CLOSED), { timeout: 2_000 }).toBe(true);
    }
  }

  async stop(): Promise<void> {
    await this.clear();
    this.process?.stdin.end();
    expect(await this.exited).toBe(0);
    expect(this.errors).not.toContain('DATA RACE');
  }
}

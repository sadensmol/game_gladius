import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { assert, expect, vi } from 'vitest';

import { REPO } from '../shared-time/codec';
import { Peer } from '../shared-time/fixture';

export class PublicFixture {
  readonly peers: Peer[] = [];
  address = '';
  clockBound = false;
  configurationError = false;
  private process: ChildProcessWithoutNullStreams | undefined;
  private exited: Promise<number | null> | undefined;
  private output = '';
  private errors = '';

  async start(): Promise<void> {
    const child = spawn('go', ['run', '-race', './web/src/qa/tech-156/public-server'], { cwd: REPO, detached: true });
    this.process = child;
    this.exited = new Promise((resolve) => child.once('exit', resolve));
    child.on('error', (error) => { this.errors += error.message; });
    child.stdout.on('data', (data: Buffer) => { this.output += data.toString(); });
    child.stderr.on('data', (data: Buffer) => { this.errors += data.toString(); });
    await vi.waitFor(() => expect(this.output.trim()).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/), { timeout: 60_000, interval: 10 });
    this.address = this.output.trim();
  }

  async reset(): Promise<void> {
    const response = await fetch(`${this.address}/reset`, { method: 'POST' });
    expect(response.status).toBe(200);
    const receipt: unknown = await response.json();
    assert(receipt !== null && typeof receipt === 'object' && 'clockBound' in receipt && 'configurationError' in receipt);
    this.clockBound = receipt.clockBound === true;
    this.configurationError = receipt.configurationError === true;
  }

  requireClock(): void {
    expect({ bound: this.clockBound, configurationError: this.configurationError }, 'legal timed traversal requires the real pre-start production clock capability')
      .toEqual({ bound: true, configurationError: false });
  }

  async connect(): Promise<Peer> {
    const peer = new Peer(this.address);
    this.peers.push(peer);
    expect(await peer.opened, 'the genuine production /meet route must upgrade the socket').toBe(true);
    return peer;
  }

  async advance(ms: number): Promise<void> {
    this.requireClock();
    expect(Number.isInteger(ms) && ms >= 0 && ms <= 60_000).toBe(true);
    expect((await fetch(`${this.address}/advance?ms=${ms}`, { method: 'POST' })).status).toBe(200);
  }

  async clear(): Promise<void> {
    const peers = this.peers.splice(0);
    for (const peer of peers) if (peer.socket.readyState === WebSocket.OPEN) peer.socket.close();
    if (peers.length > 0) await expect.poll(() => peers.every((peer) => peer.socket.readyState === WebSocket.CLOSED), { timeout: 2_000 }).toBe(true);
  }

  async stop(): Promise<void> {
    await this.clear();
    this.process?.stdin.end();
    expect(await this.exited).toBe(0);
    expect(this.errors.includes('DATA RACE')).toBe(false);
  }
}

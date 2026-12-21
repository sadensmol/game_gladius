import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import protobuf from 'protobufjs';
import { assert, expect, vi } from 'vitest';

import { BOY, BOY_MOVING_FRONT, BOY_MOVING_SIDE } from '../assets';
import { type Meeting, MEETING_KEY } from '../meet/meeting';
import type { OtherPlayer, SharedCharacter } from '../meet/wire';
import { pushUpButtonPlace } from '../scenes/club';
import { buttonLayout, handPlace, TrainingScene } from '../scenes/training';
import { combatButtons } from './combat-buttons';
import type { FakeGame, Shown } from './fake-game';

export const REPO = fileURLToPath(new URL('../../../', import.meta.url));
const schema = protobuf.loadSync(fileURLToPath(new URL('../../../proto/gladius/meet/v1/meet.proto', import.meta.url)));
export const CLIENT = schema.lookupType('gladius.meet.v1.ClientFrame');
export const SERVER = schema.lookupType('gladius.meet.v1.ServerFrame');
export const EPOCH = '0123456789abcdef0123456789abcdef';
export const CHARACTER = { x: 0.5, pose: 1, gender: 1, age: 8, kimono: 'black' };

export type Frame = {
  version?: number;
  session?: { epoch: string; sequence: number; mode: number; gameTimeMs: number };
  players?: { entry?: number; players?: { id: number; character: typeof CHARACTER & { belt?: number; busy?: boolean; pushUpMs?: number } }[] };
  five?: { entry?: number; from?: number; to?: number };
  join?: { soloTimeMs?: number };
  here?: { place?: string; entry?: number; character?: typeof CHARACTER & { belt?: number } };
};

export function clientFrame(value: Record<string, unknown>): Uint8Array {
  return CLIENT.encode(CLIENT.create({ version: 1, ...value })).finish();
}

export function serverFrame(value: Record<string, unknown>): Uint8Array {
  return SERVER.encode(SERVER.create({ version: 1, ...value })).finish();
}

export function readFrame(bytes: Uint8Array, type = SERVER): Frame {
  return type.toObject(type.decode(bytes), { longs: Number });
}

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
}

export type SpawnSpec = {
  readonly command: string;
  readonly args: readonly string[];
  readonly startTimeoutMs?: number;
  readonly stopTimeoutMs?: number;
};

const DEFAULT_SPAWN: SpawnSpec = {
  command: 'go',
  args: ['run', '-race', './internal/meet/testserver'],
  startTimeoutMs: 120_000,
  stopTimeoutMs: 5_000,
};

export class Fixture {
  readonly peers: Peer[] = [];
  address = '';
  clockBound = false;
  configurationError = false;
  private process: ChildProcessWithoutNullStreams | undefined;
  private exited: Promise<number | null> | undefined;
  private output = '';
  private errors = '';

  constructor(
    private readonly mode: 'meet' | 'app' = 'meet',
    private readonly spawnSpec: SpawnSpec = DEFAULT_SPAWN,
  ) {}

  get pid(): number | undefined {
    return this.process?.pid;
  }

  async start(): Promise<void> {
    const child = spawn(this.spawnSpec.command, [...this.spawnSpec.args], { cwd: REPO, detached: true });
    const exited = new Promise<number | null>((resolve) => child.once('exit', resolve));
    this.process = child;
    this.exited = exited;
    child.on('error', (error) => { this.errors += error.message; });
    child.stdout.on('data', (data: Buffer) => { this.output += data.toString(); });
    child.stderr.on('data', (data: Buffer) => { this.errors += data.toString(); });
    try {
      await vi.waitFor(
        () => expect(this.output.trim(), this.errors).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/),
        { timeout: this.spawnSpec.startTimeoutMs ?? 120_000, interval: 25 },
      );
      this.address = this.output.trim();
    } catch (error) {
      this.process = undefined;
      this.exited = undefined;
      await this.killGroup(child, exited);
      throw error;
    }
  }

  async reset(override?: 'meet' | 'app'): Promise<void> {
    const activeMode = override ?? this.mode;
    const suffix = activeMode === 'app' ? '?mode=app' : '';
    const response = await fetch(`${this.address}/reset${suffix}`, { method: 'POST' });
    expect(response.status).toBe(200);
    if (activeMode === 'app') {
      const receipt: unknown = await response.json();
      assert(receipt !== null && typeof receipt === 'object' && 'clockBound' in receipt && 'configurationError' in receipt);
      this.clockBound = receipt.clockBound === true;
      this.configurationError = receipt.configurationError === true;
    } else {
      this.clockBound = true;
      this.configurationError = false;
    }
  }

  requireClock(): void {
    expect({ bound: this.clockBound, configurationError: this.configurationError })
      .toEqual({ bound: true, configurationError: false });
  }

  async connect(): Promise<Peer> {
    const peer = new Peer(this.address);
    this.peers.push(peer);
    expect(await peer.opened, 'the /meet route must upgrade the binary socket').toBe(true);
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
    const child = this.process;
    const exited = this.exited;
    this.process = undefined;
    this.exited = undefined;
    let code: number | null = 0;
    try {
      await this.clear();
    } finally {
      code = await this.shutdown(child, exited);
    }
    expect(code).toBe(0);
    expect(this.errors).not.toContain('DATA RACE');
  }

  private async shutdown(
    child: ChildProcessWithoutNullStreams | undefined,
    exited: Promise<number | null> | undefined,
  ): Promise<number | null> {
    if (child === undefined || exited === undefined) return 0;
    child.stdin.end();
    const waitMs = this.spawnSpec.stopTimeoutMs ?? 5_000;
    let timedOut = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const code = await Promise.race([
      exited,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => { timedOut = true; resolve(null); }, waitMs);
        timer.unref();
      }),
    ]);
    if (timer !== undefined) clearTimeout(timer);
    return timedOut ? this.killGroup(child, exited) : code;
  }

  private async killGroup(
    child: ChildProcessWithoutNullStreams,
    exited: Promise<number | null>,
  ): Promise<number | null> {
    child.stdin.end();
    if (child.exitCode === null && child.signalCode === null && child.pid !== undefined) {
      try { process.kill(-child.pid, 'SIGTERM'); } catch { /* already exited */ }
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const code = await Promise.race([
      exited,
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), 1_000);
        timer.unref();
      }),
    ]);
    if (timer !== undefined) clearTimeout(timer);
    return code;
  }
}

export class PublicFixture extends Fixture {
  constructor() {
    super('app');
  }
}

const client = schema.lookupType('gladius.meet.v1.ClientFrame');
const server = schema.lookupType('gladius.meet.v1.ServerFrame');

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

export function encodeServerFixture(input: unknown): Uint8Array {
  let value: unknown = input;
  if (typeof input === 'string') {
    try { value = JSON.parse(input); } catch { return new Uint8Array([0]); }
  }
  const m = record(value);
  if (m === undefined) return new Uint8Array([0]);
  let wrong = false;
  const entry = m.entry;
  if (entry !== undefined && (typeof entry !== 'number' || !Number.isInteger(entry))) wrong = true;
  const character = (input: unknown): Record<string, unknown> => {
    const c = record(input) ?? {};
    for (const key of ['age', 'pushUpMs', 'id']) {
      if (c[key] !== undefined && (typeof c[key] !== 'number' || !Number.isInteger(c[key]))) wrong = true;
    }
    if (c.busy !== undefined && typeof c.busy !== 'boolean') wrong = true;
    if (c.x !== undefined && c.x !== null && typeof c.x !== 'number') wrong = true;
    if (c.age !== undefined && c.age !== null && typeof c.age !== 'number') wrong = true;
    return { ...(c.x === undefined || c.x === null ? {} : { x: c.x }),
      pose: ['stand', 'jump', 'pushUp'].indexOf(String(c.pose)) + 1,
      gender: ['girl', 'boy'].indexOf(String(c.gender)) + 1,
      age: c.age ?? 0, kimono: c.kimono ?? '', ...(c.pushUpMs === undefined ? {} : { pushUpMs: c.pushUpMs }),
      ...(c.busy === undefined ? {} : { busy: c.busy }) };
  };
  let payload: Record<string, unknown> = {};
  if (m.type === 'players' && Array.isArray(m.players)) {
    payload = { players: { ...(entry === undefined ? {} : { entry }), players: m.players.map((p: unknown) => {
      const c = record(p) ?? {};
      return { id: c.id ?? 0, character: character(c) };
    }) } };
  } else if (m.type === 'five') {
    if (typeof m.from !== 'number' || !Number.isInteger(m.from)) wrong = true;
    payload = { five: { ...(entry === undefined ? {} : { entry }), from: m.from ?? 0 } };
  }
  // Fractional integers and JSON-only scalar types migrate to malformed protobuf, not coerced defaults.
  return wrong ? new Uint8Array([0]) : server.encode(server.create({ version: 1, ...payload })).finish();
}

export function decodeClientFixture(bytes: Uint8Array): Record<string, unknown> | undefined {
  const frame = client.toObject(client.decode(bytes), { longs: Number });
  if (frame.here !== undefined) {
    const { place, entry, character: c } = frame.here;
    return { type: 'here', place, ...(entry === undefined || entry === 0 ? {} : { entry }),
      x: c.x, pose: ['stand', 'jump', 'pushUp'][c.pose - 1], gender: ['girl', 'boy'][c.gender - 1], age: c.age, kimono: c.kimono,
      ...(c.pushUpMs ? { pushUpMs: c.pushUpMs } : {}), ...(c.busy ? { busy: true } : {}) };
  }
  if (frame.away !== undefined) return { type: 'away' };
  if (frame.five !== undefined) return { type: 'five', to: frame.five.to };
  return undefined;
}


const FRAME_MS = 50;
const SAME_PLACE = 0.5;

// the other player is a boy, so the tests know him from the girl who plays
export const BOY_PLAYER: OtherPlayer = { id: 7, x: 0.5, pose: 'stand', gender: 'boy', age: 30, kimono: 'blue' };

// the other players that the server would name, and what the game would send
export class FakeMeeting implements Meeting {
  players: readonly OtherPlayer[] = [];
  comingFives: number[] = [];
  readonly sent: { readonly place: string; readonly character: SharedCharacter }[] = [];
  readonly given: number[] = [];
  aways = 0;

  readonly others = (): readonly OtherPlayer[] => this.players;
  readonly here = (place: string, character: SharedCharacter): void => {
    this.sent.push({ place, character: { ...character } });
  };
  readonly away = (): void => {
    this.aways += 1;
  };
  readonly giveFive = (to: number): void => {
    this.given.push(to);
  };
  readonly takeFives = (): readonly number[] => this.comingFives.splice(0);
}

// puts the meeting into the registry of every screen that a test opens, until vi.restoreAllMocks()
export function meetIn(meeting: Meeting): void {
  const { preload, create } = TrainingScene.prototype;
  const loadedKeys = new WeakMap<TrainingScene, Set<string>>();
  const keysOf = (scene: TrainingScene): Set<string> => {
    const keys = loadedKeys.get(scene) ?? new Set<string>();
    loadedKeys.set(scene, keys);
    return keys;
  };
  vi.spyOn(TrainingScene.prototype, 'preload').mockImplementation(function (this: TrainingScene) {
    const { svg } = this.load;
    const keys = keysOf(this);
    Object.assign(this.load, {
      svg: (key: string, url: string, size?: object) => {
        keys.add(key);
        return Reflect.apply(svg, this.load, [key, url, size]);
      },
    });
    preload.call(this);
    Object.assign(this.load, { svg });
  });
  vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, ...args) {
    const { registry } = this;
    const keys = keysOf(this);
    const get = (key: string): unknown => (key === MEETING_KEY ? meeting : registry.get(key));
    Object.assign(this, {
      registry: { get, has: (key: string) => get(key) !== undefined },
      textures: { exists: (key: string) => keys.has(key) },
    });
    create.apply(this, args);
  });
}

// the real time runs along
export function live(game: FakeGame, ms: number): void {
  for (let passed = 0; passed < ms; passed += FRAME_MS) {
    vi.advanceTimersByTime(FRAME_MS);
    game.run(FRAME_MS, FRAME_MS);
  }
}

export function otherBodies(game: FakeGame): readonly Shown[] {
  return [BOY, BOY_MOVING_FRONT, BOY_MOVING_SIDE].flatMap((picture) => game.pictures(picture)).filter(({ depth }) => depth === -1.5);
}

// the body of the only other character
export function otherBody(game: FakeGame): Shown {
  const bodies = otherBodies(game);
  const [body] = bodies;
  expect(bodies, `${game.room}: other characters`).toHaveLength(1);
  if (body === undefined) {
    throw new Error(`no other character in ${game.room}`);
  }
  return body;
}

// the round buttons that are no arrow, no settings, no food and no hand of a door
export function otherHands(game: FakeGame): readonly Shown[] {
  const { width, height } = game.window;
  const known = [
    ...Object.values(buttonLayout(width, height)),
    pushUpButtonPlace(width, height),
    ...combatButtons(width, height),
    ...(['door', 'leftDoor', 'trainDoor', 'restaurant'] as const).map((part) => handPlace(part, width, height)),
  ];
  return game
    .shown()
    .filter(({ kind, interactive, x, y }) => kind === 'circle' && interactive && known.every((place) => Math.hypot(place.x - x, place.y - y) > SAME_PLACE));
}

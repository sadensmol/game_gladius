import { create, fromBinary, toBinary, type MessageInitShape } from '@bufbuild/protobuf';
import { assert, vi } from 'vitest';

import { GAME_CLOCK_KEY, type GameClock } from '../../game-clock';
import type { Order } from '../../mcdonalds-order';
import { MEETING_KEY, serverMeeting, type GameSession } from '../../meet/meeting';
import { ClientFrameSchema, ServerFrameSchema } from '../../meet/gen/gladius/meet/v1/meet_pb';
import { TrainingScene } from '../../scenes/training';
import { openCombinedGame } from './combined-game';

// Only the browser socket boundary is buffered. Membership, clock, codec and scenes are production code.
export class BufferedSocket extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 3;
  static all: BufferedSocket[] = [];
  readyState = BufferedSocket.CONNECTING;
  binaryType = 'blob';
  readonly sent: Uint8Array[] = [];

  constructor(readonly url: string) { super(); BufferedSocket.all.push(this); }
  send(value: Uint8Array): void { assert(this.readyState === BufferedSocket.OPEN); this.sent.push(Uint8Array.from(value)); }
  open(): void { this.readyState = BufferedSocket.OPEN; this.dispatchEvent(new Event('open')); }
  close(): void { this.readyState = BufferedSocket.CLOSED; this.dispatchEvent(new Event('close')); }
  receive(value: MessageInitShape<typeof ServerFrameSchema>, extra = new Uint8Array()): void {
    const bytes = toBinary(ServerFrameSchema, create(ServerFrameSchema, { version: 1, ...value }));
    this.raw(Uint8Array.from([...bytes, ...extra]));
  }
  raw(bytes: Uint8Array): void { this.dispatchEvent(new MessageEvent('message', { data: Uint8Array.from(bytes).buffer })); }
  frames() { return this.sent.map((bytes) => fromBinary(ClientFrameSchema, bytes)); }
}

export const EPOCH = '0123456789abcdef0123456789abcdef';

export function sessionFrame(socket: BufferedSocket, time: number, sequence = 1, epoch = EPOCH): void {
  socket.receive({ payload: { case: 'session', value: { epoch, sequence: BigInt(sequence), mode: 2, gameTimeMs: time } } });
}

export function installActualSessions() {
  BufferedSocket.all = [];
  vi.stubGlobal('location', new URL('https://game.test/'));
  vi.stubGlobal('WebSocket', BufferedSocket);
  const sessions = new Map<GameClock, GameSession>();
  const createScene = TrainingScene.prototype.create;
  vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, ...args) {
    const clock: GameClock = this.registry.get(GAME_CLOCK_KEY);
    let session = sessions.get(clock);
    if (session === undefined) { session = serverMeeting(clock); sessions.set(clock, session); }
    this.registry.set(MEETING_KEY, session);
    return createScene.apply(this, args);
  });
  return { sessions, destroy: () => { for (const session of sessions.values()) session.destroy(); } };
}

export function startActualGame(data: Parameters<typeof openCombinedGame>[0] & { readonly order?: Order }) {
  const host = openCombinedGame(data);
  const activate = () => { for (const [key, value] of Object.entries(host.device)) vi.stubGlobal(key, value); };
  // Two actual local game instances must not borrow the other's device storage when a test switches players.
  const game = new Proxy(host, { get(target, property, receiver) {
    const value: unknown = Reflect.get(target, property, receiver);
    return typeof value === 'function' ? (...args: unknown[]) => { activate(); return Reflect.apply(value, target, args); } : value;
  } });
  game.start();
  return game;
}

export function socketForNewGame(before: number): BufferedSocket {
  expectSocketCount(before + 1);
  const socket = BufferedSocket.all[before]; assert(socket !== undefined);
  socket.open();
  return socket;
}

function expectSocketCount(count: number): void { assert(BufferedSocket.all.length === count, 'the actual membership starts one socket per game'); }

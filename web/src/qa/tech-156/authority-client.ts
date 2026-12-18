import { assert, expect, vi } from 'vitest';

import { GameClock } from '../../game-clock';
import { serverMeeting } from '../../meet/meeting';
import { APP_SEED, decode, encode, type Frame } from './authority-codec';

export class AuthoritySocket extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 3;
  static all: AuthoritySocket[] = [];
  readyState = AuthoritySocket.CONNECTING;
  binaryType = 'blob';
  readonly sent: Uint8Array[] = [];
  constructor(readonly url: string) { super(); AuthoritySocket.all.push(this); }
  send(bytes: Uint8Array): void { assert(this.readyState === AuthoritySocket.OPEN); this.sent.push(Uint8Array.from(bytes)); }
  open(): void { this.readyState = AuthoritySocket.OPEN; this.dispatchEvent(new Event('open')); }
  close(): void { this.readyState = AuthoritySocket.CLOSED; this.dispatchEvent(new Event('close')); }
  receive(value: Record<string, unknown>): void { this.raw(encode('Server', value)); }
  raw(bytes: Uint8Array): void { this.dispatchEvent(new MessageEvent('message', { data: Uint8Array.from(bytes).buffer })); }
  messages(): Frame[] { return this.sent.map((bytes) => decode(bytes, 'Client')); }
}

export function call(session: object, name: string, ...args: unknown[]): unknown {
  const method: unknown = Reflect.get(session, name);
  assert(typeof method === 'function', `the published GameSession.${name} contract is callable`);
  return Reflect.apply(method, session, args);
}

export function view(session: object): object {
  const value = call(session, 'owner');
  assert(value !== null && typeof value === 'object', 'the managed session exposes its confirmed owner view');
  expect(['credential', 'resumeCredential', 'startNonce'].some((key) => key in value), 'application owner views never expose transport credentials').toBe(false);
  return value;
}

export function client() {
  AuthoritySocket.all = [];
  vi.stubGlobal('location', new URL('https://game.test/'));
  vi.stubGlobal('WebSocket', AuthoritySocket);
  const clock = new GameClock();
  const session = serverMeeting(clock);
  call(session, 'initialize', APP_SEED);
  session.start();
  const socket = AuthoritySocket.all[0];
  assert(socket !== undefined, 'managed initialize/start creates its real transport socket');
  socket.open();
  expect(socket.messages().some((message) => message.version === 2 && message.openGame !== undefined), 'managed transport must send the adopted OpenGame, not v1 Join').toBe(true);
  return { session, socket, clock };
}

export const SESSION = { epoch: '0123456789abcdef0123456789abcdef', sequence: 1, mode: 2, gameTimeMs: 480_000, generation: 1 };
export const PUBLIC_PEER = { id: 7, character: { x: 0.25, pose: 1, gender: 1, age: 30, kimono: 'black', belt: 2 } };
export const SNAPSHOT = {
  generation: 1, sequence: 1, appliedRequest: 0, entry: 0, gameTimeMs: 480_000,
  place: { room: 'firstTrain', instance: 'test-train', width: 800, floorY: 580, minX: 140, maxX: 660 },
  actor: { worldX: 200, floorY: 580, pose: 1, direction: 0, kimonoOn: true },
  inventory: { slots: [{ index: 0, item: 'apple', sourceId: 'kitchen.fridge.apple' }], selected: 0 },
  profile: { gender: 1, age: 30, kimono: 'black', belt: 2, homeStop: 'varketili', floor: 1 },
  core: { rest: { kind: 1 }, restaurant: { step: 1 }, club: { phase: 1, practice: { phase: 1 } } },
};

export function ready(socket: AuthoritySocket, generation = 1, entry = 0, sequence = 1): void {
  socket.receive({ session: { ...SESSION, generation } });
  socket.receive({ ownerSnapshot: { ...SNAPSHOT, generation, entry, sequence, resumeCredential: new Uint8Array(32).fill(7) } });
  socket.receive({ openResult: { status: generation === 1 ? 1 : 2, generation, ownerSequence: sequence } });
}

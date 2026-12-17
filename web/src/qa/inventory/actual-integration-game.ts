import { create, fromBinary, toBinary, type MessageInitShape } from '@bufbuild/protobuf';
import { assert, vi } from 'vitest';

import { CHARACTER_REGISTRY_KEY, type Character } from '../../character';
import { GAME_CLOCK_KEY, type GameClock } from '../../game-clock';
import type { Inventory } from '../../inventory';
import type { Order } from '../../mcdonalds-order';
import { MEETING_KEY, serverMeeting, type GameSession } from '../../meet/meeting';
import type { ServerFrameSchema as V1ServerFrameSchema } from '../../meet/gen/gladius/meet/v1/meet_pb';
import { ClientFrameSchema, ServerFrameSchema } from '../../meet/gen/gladius/meet/v2/meet_pb';
import { TrainingScene } from '../../scenes/training';
import { openCombinedGame } from './combined-game';

const BASE_OWNER = {
  appliedRequest: 0n,
  entry: 0n,
  place: { room: 'firstTrain', instance: 'test-train', width: 800, floorY: 580, minX: 140, maxX: 660 },
  actor: { worldX: 200, floorY: 580, pose: 1, direction: 0, kimonoOn: true },
  inventory: { slots: [] },
  profile: { gender: 1, age: 8, kimono: 'black', belt: 2, homeStop: 'varketili', floor: 1 },
  core: { rest: { kind: 1 }, restaurant: { step: 1 }, club: { phase: 1, practice: { phase: 1 } } },
} as const;

// Only the browser socket boundary is buffered. Membership, clock, codec and scenes are production code.
export class BufferedSocket extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 3;
  static all: BufferedSocket[] = [];
  readyState = BufferedSocket.CONNECTING;
  binaryType = 'blob';
  readonly sent: Uint8Array[] = [];
  generation = 1;
  ownerSequence = 0;
  publicSequence = 0;
  attached = false;

  constructor(readonly url: string) {
    super();
    this.generation = BufferedSocket.all.length + 1;
    BufferedSocket.all.push(this);
  }
  send(value: Uint8Array): void { assert(this.readyState === BufferedSocket.OPEN); this.sent.push(Uint8Array.from(value)); }
  open(): void { this.readyState = BufferedSocket.OPEN; this.dispatchEvent(new Event('open')); }
  close(): void { this.readyState = BufferedSocket.CLOSED; this.dispatchEvent(new Event('close')); }
  receive(value: MessageInitShape<typeof V1ServerFrameSchema>, extra = new Uint8Array()): void {
    const generation = BigInt(this.generation);
    let payload: MessageInitShape<typeof ServerFrameSchema>['payload'];
    const incoming = value.payload;
    if (incoming?.case === 'session' && incoming.value !== undefined) {
      const s = incoming.value;
      payload = { case: 'session', value: { epoch: s.epoch, sequence: s.sequence, mode: s.mode, gameTimeMs: s.gameTimeMs, generation } };
    } else if (incoming?.case === 'players' && incoming.value !== undefined) {
      this.publicSequence += 1;
      const p = incoming.value;
      payload = {
        case: 'players',
        value: {
          entry: p.entry,
          generation,
          sequence: BigInt(this.publicSequence),
          players: (p.players ?? []).map((item) => ({
            id: item.id,
            character: item.character === undefined ? undefined : {
              x: item.character.x,
              pose: item.character.pose,
              gender: item.character.gender,
              age: item.character.age,
              kimono: item.character.kimono,
              pushUpMs: item.character.pushUpMs,
              busy: item.character.busy,
              belt: item.character.belt,
            },
          })),
        },
      };
    } else if (incoming?.case === 'five' && incoming.value !== undefined) {
      const f = incoming.value;
      payload = { case: 'five', value: { entry: f.entry, from: f.from, generation, publicSequence: BigInt(Math.max(1, this.publicSequence)) } };
    } else if (incoming?.case === 'roster' && incoming.value !== undefined) {
      const r = incoming.value;
      payload = {
        case: 'roster',
        value: {
          requestId: r.requestId,
          nextAfterId: r.nextAfterId,
          generation,
          players: (r.players ?? []).map((item) => ({ id: item.id, name: item.name })),
        },
      };
    }
    const bytes = toBinary(ServerFrameSchema, create(ServerFrameSchema, { version: 2, payload }));
    this.raw(Uint8Array.from([...bytes, ...extra]));
  }
  receiveV2(value: MessageInitShape<typeof ServerFrameSchema>, extra = new Uint8Array()): void {
    const bytes = toBinary(ServerFrameSchema, create(ServerFrameSchema, { version: 2, ...value }));
    this.raw(Uint8Array.from([...bytes, ...extra]));
  }
  raw(bytes: Uint8Array): void { this.dispatchEvent(new MessageEvent('message', { data: Uint8Array.from(bytes).buffer })); }
  frames() { return this.sent.map((bytes) => fromBinary(ClientFrameSchema, bytes)); }
}

export const EPOCH = '0123456789abcdef0123456789abcdef';

export function sessionFrame(socket: BufferedSocket, time: number, sequence = 1, epoch = EPOCH): void {
  const generation = BigInt(socket.generation);
  socket.receiveV2({ payload: { case: 'session', value: { epoch, sequence: BigInt(sequence), mode: 2, gameTimeMs: time, generation } } });
  if (!socket.attached) {
    socket.attached = true;
    const ownerSequence = BigInt(Math.max(socket.ownerSequence + 1, sequence, socket.generation));
    socket.ownerSequence = Number(ownerSequence);
    socket.receiveV2({
      payload: {
        case: 'ownerSnapshot',
        value: {
          ...BASE_OWNER,
          inventory: { slots: [] },
          generation,
          sequence: ownerSequence,
          gameTimeMs: time,
          resumeCredential: new Uint8Array(32).fill(7),
        },
      },
    });
    socket.receiveV2({
      payload: {
        case: 'openResult',
        value: { status: socket.generation === 1 ? 1 : 2, generation, ownerSequence },
      },
    });
  }
}

export function installActualSessions(options?: { readonly seedFromScene?: boolean }) {
  BufferedSocket.all = [];
  const sessionStore = new Map<string, string>();
  vi.stubGlobal('sessionStorage', {
    getItem: (key: string) => sessionStore.get(key) ?? null,
    setItem: (key: string, value: string) => { sessionStore.set(key, value); },
    removeItem: (key: string) => { sessionStore.delete(key); },
  });
  vi.stubGlobal('location', new URL('https://game.test/'));
  vi.stubGlobal('WebSocket', BufferedSocket);
  const sessions = new Map<GameClock, GameSession>();
  const createScene = TrainingScene.prototype.create;
  vi.spyOn(TrainingScene.prototype, 'create').mockImplementation(function (this: TrainingScene, ...args) {
    const clock: GameClock = this.registry.get(GAME_CLOCK_KEY);
    let session = sessions.get(clock);
    if (session === undefined) {
      sessionStore.delete('gladius.authority');
      session = serverMeeting(clock);
      const character = options?.seedFromScene ? (this.registry.get(CHARACTER_REGISTRY_KEY) as Character | undefined) : undefined;
      const brought: Inventory | undefined = options?.seedFromScene ? args[0]?.inventory : undefined;
      const inventory: Inventory = brought === undefined
        ? { slots: [undefined, undefined, undefined, undefined] }
        : brought.using?.kind !== undefined
          ? { slots: brought.slots, ...(brought.selected === undefined ? {} : { selected: brought.selected }), ...(brought.storedWaterSips === undefined ? {} : { storedWaterSips: brought.storedWaterSips }) }
          : brought;
      session.initialize({
        soloTimeMs: clock.totalMs(),
        profile: character === undefined
          ? { gender: 'girl', age: 8, kimono: 'black', belt: 'white', homeStop: 'varketili', floor: 1 }
          : { gender: character.gender, age: character.age, kimono: character.kimono, belt: character.belt, homeStop: character.homeStop ?? 'varketili', floor: character.floor },
        inventory,
      });
      sessions.set(clock, session);
    }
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

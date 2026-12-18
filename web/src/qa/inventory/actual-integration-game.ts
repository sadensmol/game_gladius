import { create, fromBinary, toBinary, type MessageInitShape } from '@bufbuild/protobuf';
import { assert, vi } from 'vitest';

import { CHARACTER_REGISTRY_KEY, type Character } from '../../character';
import { GAME_CLOCK_KEY, type GameClock } from '../../game-clock';
import type { Inventory } from '../../inventory';
import type { Order } from '../../mcdonalds-order';
import { SCENE_GAMEPLAY_KEY, type SceneGameplay } from '../../meet/gameplay';
import { HydrationStateSchema, WholeBottleSchema } from '../../meet/gen/gladius/meet/v2/hydration_pb';
import type { ServerFrameSchema as V1ServerFrameSchema } from '../../meet/gen/gladius/meet/v1/meet_pb';
import { ClientFrameSchema, ServerFrameSchema, type CoreStateSchema, type InventorySlotSchema, type InventoryStateSchema, type OwnerSnapshotSchema } from '../../meet/gen/gladius/meet/v2/meet_pb';
import { MEETING_KEY, serverMeeting, type GameSession } from '../../meet/meeting';
import { TrainingScene } from '../../scenes/training';
import { openCombinedGame } from './combined-game';

export type OwnerInit = Exclude<MessageInitShape<typeof OwnerSnapshotSchema>, { readonly $typeName: string }>;
type CoreInit = Exclude<MessageInitShape<typeof CoreStateSchema>, { readonly $typeName: string }>;
type InventoryInit = Exclude<MessageInitShape<typeof InventoryStateSchema>, { readonly $typeName: string }>;
type SlotInit = Exclude<MessageInitShape<typeof InventorySlotSchema>, { readonly $typeName: string }>;

const BASE_CORE: CoreInit = {
  rest: { kind: 1, preRestX: 400, toiletOpen: false },
  holders: [],
  restaurant: { step: 1, dishes: [] },
  club: { phase: 1, pushUps: 0, repeatMs: 0, warmUpMs: 0, fromX: 0, gatherMs: 0, greetingMs: 0, practice: { phase: 1 } },
};

const BASE_OWNER: OwnerInit = {
  appliedRequest: 0n,
  entry: 0n,
  place: { room: 'firstTrain', instance: 'test-train', width: 800, floorY: 580, minX: 140, maxX: 660, targets: [], seats: [], npcs: [] },
  actor: { worldX: 200, floorY: 580, pose: 1, direction: 0, kimonoOn: true },
  inventory: { slots: [] },
  profile: { gender: 1, age: 8, kimono: 'black', belt: 2, homeStop: 'varketili', floor: 1 },
  core: BASE_CORE,
  paused: false,
  domains: [],
  sources: [],
  activities: [],
};

export function toWireInventory(inventory: Inventory | undefined): InventoryInit {
  if (inventory === undefined) return { slots: [] };
  const slots: SlotInit[] = [];
  for (const [index, entry] of inventory.slots.entries()) {
    if (entry === undefined) continue;
    if (entry.item === 'waterBottle') {
      slots.push({
        index,
        item: 'waterBottle',
        sourceId: entry.sourceId,
        details: { case: 'waterBottle', value: create(WholeBottleSchema, { remainingSips: entry.remainingSips }) },
      });
    } else {
      slots.push({ index, item: entry.item, ...(entry.sourceId === undefined ? {} : { sourceId: entry.sourceId }) });
    }
  }
  return { slots, ...(inventory.selected === undefined ? {} : { selected: inventory.selected }) };
}

function managedOwnerForScene(room: string, character: Character | undefined, inventory: Inventory | undefined, kimonoOn: boolean): OwnerInit {
  const width = room === 'club' ? 2400 : room === 'varketiliStreet' ? 3200 : 800;
  const minX = room === 'firstTrain' || room === 'secondTrain' || room === 'firstTrainBack' || room === 'secondTrainBack' ? 140 : 100;
  const maxX = room === 'firstTrain' || room === 'secondTrain' || room === 'firstTrainBack' || room === 'secondTrainBack' ? 660 : width - 100;
  const worldX = room === 'club' ? 1200 : room === 'varketiliStreet' ? 600 : room === 'firstTrain' ? 200 : 400;
  const belt = character?.belt === 'none' ? 1 : character?.belt === 'grey-white' ? 3 : 2;
  const core: CoreInit = room === 'club'
    ? {
      ...BASE_CORE,
      club: { phase: 7, pushUps: 0, repeatMs: 0, warmUpMs: 6000, fromX: worldX, gatherMs: 1000, greetingMs: 1800, practice: { phase: 3, correctCount: 0, feedback: 1 } },
    }
    : BASE_CORE;
  const domains: NonNullable<OwnerInit['domains']> = room === 'club'
    ? [{ value: { case: 'hydration', value: create(HydrationStateSchema, { phase: 1, elapsedGameMs: 0, sips: 0, viewSuspended: false, illnessSequence: 0n }) } }]
    : [];
  return {
    ...BASE_OWNER,
    place: { room, instance: `test-${room}`, width, floorY: 580, minX, maxX, targets: [], seats: [], npcs: [] },
    actor: { worldX, floorY: 580, pose: 1, direction: 0, kimonoOn },
    inventory: toWireInventory(inventory),
    profile: character === undefined
      ? BASE_OWNER.profile
      : { gender: character.gender === 'girl' ? 1 : 2, age: character.age, kimono: character.kimono, belt, homeStop: character.homeStop ?? 'varketili', floor: character.floor },
    core,
    domains,
  };
}

export class BufferedSocket extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 3;
  static all: BufferedSocket[] = [];
  static nextOwnerSequence = 0;
  static pendingInitialOwner: OwnerInit | undefined;
  readyState = BufferedSocket.CONNECTING;
  binaryType = 'blob';
  readonly sent: Uint8Array[] = [];
  generation = 1;
  ownerSequence = 0;
  publicSequence = 0;
  attached = false;
  lastOwner: OwnerInit | undefined;

  constructor(readonly url: string) {
    super();
    this.generation = BufferedSocket.all.length + 1;
    this.lastOwner = BufferedSocket.pendingInitialOwner ?? BufferedSocket.all.at(-1)?.lastOwner;
    BufferedSocket.pendingInitialOwner = undefined;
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
  intents() {
    return this.frames()
      .filter((frame) => frame.payload.case === 'intent')
      .map((frame) => (frame.payload.case === 'intent' ? frame.payload.value : undefined))
      .filter((intent) => intent !== undefined);
  }
  ackIntent(overrides: OwnerInit = {}, status: 1 | 2 = 1) {
    const latest = this.intents().at(-1);
    assert(latest !== undefined, 'an outbound gameplay intent exists to acknowledge');
    BufferedSocket.nextOwnerSequence = Math.max(BufferedSocket.nextOwnerSequence + 1, this.ownerSequence + 1);
    this.ownerSequence = BufferedSocket.nextOwnerSequence;
    const ownerSequence = BigInt(this.ownerSequence);
    const generation = BigInt(this.generation);
    const nextOwner: OwnerInit = {
      ...(this.lastOwner ?? BASE_OWNER),
      ...overrides,
      generation,
      sequence: ownerSequence,
      appliedRequest: latest.request,
    };
    this.lastOwner = nextOwner;
    this.receiveV2({ payload: { case: 'ownerSnapshot', value: nextOwner } });
    this.receiveV2({ payload: { case: 'intentResult', value: { generation, request: latest.request, status, ownerSequence } } });
    return latest;
  }
}

export const EPOCH = '0123456789abcdef0123456789abcdef';

export function sessionFrame(socket: BufferedSocket, time: number, sequence = 1, epoch = EPOCH, ownerOverrides: OwnerInit = {}): void {
  const generation = BigInt(socket.generation);
  socket.receiveV2({ payload: { case: 'session', value: { epoch, sequence: BigInt(sequence), mode: 2, gameTimeMs: time, generation } } });
  if (!socket.attached) {
    socket.attached = true;
    BufferedSocket.nextOwnerSequence = Math.max(BufferedSocket.nextOwnerSequence + 1, socket.ownerSequence + 1, sequence, socket.generation);
    socket.ownerSequence = BufferedSocket.nextOwnerSequence;
    const ownerSequence = BigInt(socket.ownerSequence);
    const owner: OwnerInit = {
      ...(socket.lastOwner ?? BASE_OWNER),
      ...ownerOverrides,
      generation,
      sequence: ownerSequence,
      appliedRequest: 0n,
      gameTimeMs: time,
      resumeCredential: new Uint8Array(32).fill(7),
    };
    socket.lastOwner = owner;
    socket.receiveV2({ payload: { case: 'ownerSnapshot', value: owner } });
    socket.receiveV2({ payload: { case: 'openResult', value: { status: socket.generation === 1 ? 1 : 2, generation, ownerSequence } } });
  } else if (Object.keys(ownerOverrides).length > 0) {
    BufferedSocket.nextOwnerSequence = Math.max(BufferedSocket.nextOwnerSequence + 1, socket.ownerSequence + 1);
    socket.ownerSequence = BufferedSocket.nextOwnerSequence;
    const ownerSequence = BigInt(socket.ownerSequence);
    const owner: OwnerInit = {
      ...(socket.lastOwner ?? BASE_OWNER),
      ...ownerOverrides,
      generation,
      sequence: ownerSequence,
      gameTimeMs: time,
    };
    socket.lastOwner = owner;
    socket.receiveV2({ payload: { case: 'ownerSnapshot', value: owner } });
  }
}

export function installActualSessions(options?: { readonly seedFromScene?: boolean; readonly managed?: boolean }) {
  BufferedSocket.all = [];
  BufferedSocket.nextOwnerSequence = 0;
  BufferedSocket.pendingInitialOwner = undefined;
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
      const character = this.registry.get(CHARACTER_REGISTRY_KEY) as Character | undefined;
      const room = args[0]?.room ?? 'bedroom';
      const kimonoOn = args[0]?.kimonoOn ?? false;
      const brought: Inventory | undefined = args[0]?.inventory;
      const inventory: Inventory = brought === undefined
        ? { slots: [undefined, undefined, undefined, undefined] }
        : brought.using?.kind !== undefined
          ? { slots: brought.slots, ...(brought.selected === undefined ? {} : { selected: brought.selected }), ...(brought.storedWaterSips === undefined ? {} : { storedWaterSips: brought.storedWaterSips }) }
          : brought;
      if (options?.managed) {
        BufferedSocket.pendingInitialOwner = managedOwnerForScene(room, character, inventory, kimonoOn);
      } else {
        session.initialize({
          soloTimeMs: clock.totalMs(),
          profile: options?.seedFromScene && character !== undefined
            ? { gender: character.gender, age: character.age, kimono: character.kimono, belt: character.belt, homeStop: character.homeStop ?? 'varketili', floor: character.floor }
            : { gender: 'girl', age: 8, kimono: 'black', belt: 'white', homeStop: 'varketili', floor: 1 },
          inventory: options?.seedFromScene ? inventory : { slots: [undefined, undefined, undefined, undefined] },
        });
      }
      sessions.set(clock, session);
    }
    this.registry.set(MEETING_KEY, session);
    if (options?.managed) {
      this.registry.set(SCENE_GAMEPLAY_KEY, { kind: 'managed', session } satisfies SceneGameplay);
    }
    return createScene.apply(this, args);
  });
  return { sessions, destroy: () => { for (const session of sessions.values()) session.destroy(); } };
}

export function startActualGame(data: Parameters<typeof openCombinedGame>[0] & { readonly order?: Order }) {
  const host = openCombinedGame(data);
  const activate = () => { for (const [key, value] of Object.entries(host.device)) vi.stubGlobal(key, value); };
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

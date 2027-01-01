import { randomBytes } from 'node:crypto';
import protobuf from 'protobufjs';
import { assert, expect, vi } from 'vitest';
import { create, fromBinary, toBinary, type MessageInitShape } from '@bufbuild/protobuf';
import { ClientFrameSchema, GameplayIntentSchema, ServerFrameSchema, type ServerFrame } from '../meet/gen/gladius/meet/v2/meet_pb';

import { GameClock } from '../game-clock';
import { personGait, runningGait } from '../person-motion';
import { serverMeeting } from '../meet/meeting';
import { CLIENT as V1_CLIENT, SERVER as V1_SERVER, type Peer, type PublicFixture } from './meet-server';

const combatCache = new WeakMap<Observation, ServerFrame[]>();

export function combatFrames(peer: Observation) {
  const decoded = combatCache.get(peer) ?? [];
  for (let index = decoded.length; index < peer.bytes.length; index += 1) {
    const bytes = peer.bytes[index];
    assert(bytes !== undefined);
    decoded.push(fromBinary(ServerFrameSchema, bytes));
  }
  combatCache.set(peer, decoded);
  return decoded;
}

export function combatOwner(peer: Observation) {
  return combatFrames(peer).flatMap(({ payload }) => payload.case === 'ownerSnapshot' ? [payload.value] : []).at(-1);
}

export function combatPlayers(peer: Observation) {
  const current = combatOwner(peer);
  return combatFrames(peer).flatMap(({ payload }) => payload.case === 'players' &&
    payload.value.generation === current?.generation && payload.value.entry === current.entry ? [payload.value] : []).at(-1);
}

export async function combatSubmit(peer: Peer, action: {
  body: MessageInitShape<typeof GameplayIntentSchema>['body'];
  request?: bigint;
  entry?: bigint;
}) {
  const before = combatOwner(peer);
  assert(before !== undefined);
  const request = action.request ?? before.appliedRequest + 1n;
  const offset = peer.bytes.length;
  peer.socket.send(toBinary(ClientFrameSchema, create(ClientFrameSchema, {
    version: 2,
    payload: { case: 'intent', value: { generation: before.generation, request,
      entry: action.entry ?? before.entry, body: action.body } },
  })));
  const result = () => combatFrames(peer).slice(offset).flatMap(({ payload }) =>
    payload.case === 'intentResult' && payload.value.generation === before.generation &&
    payload.value.request === request ? [payload.value] : []).at(-1);
  await expect.poll(() => {
    const received = result();
    return peer.closeCode !== undefined || (received !== undefined &&
      (combatOwner(peer)?.sequence ?? 0n) >= received.ownerSequence);
  }, { timeout: 2_000, interval: 1 }).toBe(true);
  return result();
}

export async function combatPair(fixture: PublicFixture): Promise<readonly [Peer, Peer]> {
  const first = await publicOpen(fixture);
  const second = await publicOpen(fixture);
  for (const peer of [first, second]) {
    await commonArea(fixture, peer);
    await through(fixture, peer, 'leftDoor', 'street');
  }
  await walk(fixture, first, { x: state(second).actor.worldX, reach: 1 });
  await reciprocal(first, second);
  return [first, second];
}

// --- authority-codec ---
const authoritySchema = protobuf.parse(`syntax = "proto3";
message Profile { uint32 gender=1; uint32 age=2; string kimono=3; optional uint32 belt=4; string home_stop=5; uint32 floor=6; }
message Slot { uint32 index=1; string item=2; optional string source_id=3; }
message ItemUse { uint32 slot=1; uint32 elapsed_ms=2; }
message Inventory { repeated Slot slots=1; optional uint32 selected=2; ItemUse using=3; }
message Create { double solo_time_ms=1; Profile profile=2; Inventory inventory=3; bytes start_nonce=4; }
message ResumeGame { bytes credential=1; uint64 confirmed_sequence=2; }
message OpenGame { oneof request { Create create=1; ResumeGame resume=2; } }
message Move { sint32 direction=1; }
message Empty {}
message UseTarget { string target_id=1; }
message Sit { uint32 seat=1; }
message SelectSlot { uint32 slot=1; }
message UseSelected { uint32 action=1; }
message EditProfile { Profile profile=1; }
message ReturnSource { string source_id=1; }
message Five { uint64 to=1; }
message Club { uint32 action=1; optional uint32 move=2; }
message Intent { uint64 generation=1; uint64 request=2; uint64 entry=3;
 oneof body { Move move=10; Empty jump=11; UseTarget use_target=12; Sit sit=13; Empty stand=14;
 SelectSlot select_slot=15; UseSelected use_selected=16; Empty pause=17; Empty resume=18;
 EditProfile edit_profile=19; ReturnSource return_source=40; Five give_five=41; Club club=43; } }
message Ack { uint64 generation=1; uint64 sequence=2; }
message Character { optional double x=1; uint32 pose=2; uint32 gender=3; uint32 age=4; string kimono=5;
 uint32 push_up_ms=6; bool busy=7; optional uint32 belt=8; optional uint32 seat=9; PublicMotion motion=10; }
message Here { string place=1; uint64 entry=2; Character character=3; }
message Client { uint32 version=1; oneof payload { Here here=4; OpenGame open_game=7; Intent intent=8; Ack owner_ack=9; } }
message Session { string epoch=1; uint64 sequence=2; uint32 mode=3; optional double game_time_ms=4; uint64 generation=5; }
message Box { double x=1; double y=2; double width=3; double height=4; }
message Target { string id=1; Box bounds=2; double center_x=3; double center_y=4; double reach=5; uint32 reach_kind=6; bool enabled=7; }
message Anchor { double world_x=1; double floor_y=2; }
message Seat { uint32 seat=1; uint32 occupant=2; optional uint64 public_player_id=3; optional uint32 npc=4; Anchor anchor=5; }
message Journey { string train=1; string current_stop=3; bool doors_open=4; double next_event_game_ms=5; }
message PublicMotion { uint32 kind=1; uint32 elapsed_ms=2; uint32 duration_ms=3; double floor_y=4; double size_share=5; }
message Npc { uint32 id=1; string picture=2; double world_x=3; optional uint32 seat=4; PublicMotion motion=5; }
message Lift { uint64 trip=1; sint32 from_floor=2; sint32 to_floor=3; sint32 current_floor=4; uint32 remaining_ms=5; bool doors_open=6; }
message Place { string room=1; string instance=2; double width=3; double floor_y=4; repeated Target targets=5; repeated Seat seats=6;
 Journey journey=7; repeated Npc npcs=8; double min_x=9; double max_x=10; Lift lift=11; }
message Actor { double world_x=1; double floor_y=2; uint32 pose=3; optional uint32 seat=4; sint32 direction=5;
 uint32 jump_ms=6; uint32 push_up_ms=7; bool kimono_on=8; }
message Source { string source_id=1; bool owned=2; bool open=3; optional double ready_at_game_ms=4; }
message Activity { string id=1; uint32 elapsed_ms=2; uint32 phase=3; uint32 progress=4; }
message Rest { uint32 kind=1; double pre_rest_x=2; bool toilet_open=3; }
message Cooking { uint32 dish=1; double ready_at_game_ms=2; }
message Restaurant { uint32 step=1; repeated uint32 dishes=2; uint32 left_ms=3; }
message Practice { uint32 phase=1; uint32 elapsed_ms=2; uint32 correct_count=3; uint32 feedback=4; optional uint32 move=5; }
message ClubState { uint32 phase=1; uint32 push_ups=2; uint32 repeat_ms=3; uint32 warm_up_ms=4; double from_x=5;
 uint32 gather_ms=6; uint32 greeting_ms=7; Practice practice=8; }
message Wash { uint32 part=1; uint32 elapsed_ms=2; }
message Door { uint32 kind=1; string target=2; string destination=3; uint32 elapsed_ms=4; sint32 from_floor=5;
 sint32 to_floor=6; bool late=7; Anchor arrival=8; optional uint32 portal_origin=9; }
message Core { Rest rest=1; repeated uint32 holders=2; Cooking cooking=3; Restaurant restaurant=4; ClubState club=5; Wash wash=6; Door transition=7; }
message Owner { uint64 generation=1; uint64 sequence=2; uint64 applied_request=3; uint64 entry=4; double game_time_ms=5;
 Place place=6; Actor actor=7; Inventory inventory=8; repeated Source sources=9; repeated Activity activities=10;
 bool paused=11; optional bytes resume_credential=12; Profile profile=14; Core core=15; }
message Result { uint64 generation=1; uint64 request=2; uint32 status=3; optional uint32 refusal=4; uint64 owner_sequence=5; }
message OpenResult { uint32 status=1; uint64 generation=2; uint64 owner_sequence=3; }
message Other { uint64 id=1; Character character=2; }
message Players { uint64 entry=1; repeated Other players=2; Place world=3; uint64 sequence=4; uint64 generation=5; }
message TakeFive { uint64 entry=1; uint64 from=2; uint64 generation=3; uint64 public_sequence=4; }
message Server { uint32 version=1; oneof payload { Session session=2; Players players=3; TakeFive five=4;
 Owner owner_snapshot=5; Result intent_result=6; OpenResult open_result=7; } }
`).root;

export const PROFILE = { gender: 1, age: 30, kimono: 'black', belt: 2, homeStop: 'varketili', floor: 1 } as const;
export const APP_PROFILE = { gender: 'girl', age: 30, kimono: 'black', belt: 'white', homeStop: 'varketili', floor: 1 } as const;
export const APPLE = { index: 0, item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
export const PLATE = { index: 1, item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
export const SEED = { soloTimeMs: 480_000, profile: PROFILE, inventory: { slots: [APPLE, PLATE], selected: 0 } };
export const APP_SEED = { soloTimeMs: 480_000, profile: APP_PROFILE,
  inventory: { slots: [{ item: 'apple', sourceId: APPLE.sourceId }, { item: 'plate', sourceId: PLATE.sourceId }, undefined, undefined], selected: 0 } };

export type Owner = {
  generation: number; sequence: number; appliedRequest?: number; entry?: number; gameTimeMs: number;
  place: { room: string; instance: string; width: number; floorY: number; minX: number; maxX: number;
    targets?: { id: string; centerX: number; centerY: number; reach: number; reachKind?: number; enabled?: boolean }[];
    seats?: { seat: number; occupant?: number; publicPlayerId?: number; npc?: number; anchor?: { worldX: number; floorY: number } }[];
    journey?: { train: string; currentStop: string; doorsOpen?: boolean; nextEventGameMs: number };
    npcs?: { id: number; picture: string; worldX: number; seat?: number }[];
    lift?: { trip?: number; fromFloor?: number; toFloor?: number; currentFloor?: number; remainingMs?: number; doorsOpen?: boolean } };
  actor: { worldX: number; floorY: number; pose: number; seat?: number; direction?: number; kimonoOn?: boolean; pushUpMs?: number };
  inventory: { slots?: { index?: number; item: string; sourceId?: string }[]; selected?: number; using?: { slot?: number; elapsedMs?: number } };
  sources?: { sourceId: string; owned?: boolean; open?: boolean }[];
  core: { rest?: { kind: number }; holders?: number[]; cooking?: { dish: number; readyAtGameMs: number }; wash?: { part: number; elapsedMs?: number };
    transition?: { kind: number; target: string; destination: string; elapsedMs?: number; arrival?: { worldX: number; floorY: number } };
    club?: { phase: number; pushUps?: number; repeatMs?: number; warmUpMs?: number; gatherMs?: number; greetingMs?: number } };
  paused?: boolean; resumeCredential?: number[]; profile: { gender: number; age: number; kimono: string; belt?: number; homeStop: string; floor: number };
};
export type Result = { generation: number; request: number; status: number; refusal?: number; ownerSequence: number };
export type AuthorityFrame = {
  version?: number;
  session?: { epoch: string; sequence: number; mode: number; gameTimeMs: number; generation?: number };
  ownerSnapshot?: Owner;
  openResult?: { status: number; generation?: number; ownerSequence?: number };
  intentResult?: Result;
  players?: { entry?: number; sequence?: number; generation?: number; world?: Owner['place']; players?: { id: number; character: Record<string, unknown> }[] };
  five?: { from: number; entry?: number; generation?: number; publicSequence?: number };
  openGame?: Record<string, unknown>; intent?: Record<string, unknown>;
};

export function encode(side: 'Client' | 'Server', value: Record<string, unknown>): Uint8Array<ArrayBuffer> {
  const type = authoritySchema.lookupType(side);
  return Uint8Array.from(type.encode(type.create({ version: 2, ...value })).finish());
}

export function decode(bytes: Uint8Array, side = 'Server'): AuthorityFrame {
  const type = authoritySchema.lookupType(side);
  const value: AuthorityFrame = type.toObject(type.decode(bytes), { longs: Number, bytes: Array, arrays: true });
  for (const slot of value.ownerSnapshot?.inventory?.slots ?? []) {
    if (slot.index === undefined) slot.index = 0;
  }
  return value;
}

export function rawIntent(header: { generation: number; request: number; entry?: number }, bodyTag: number, body: readonly number[]): Uint8Array<ArrayBuffer> {
  const intent = protobuf.Writer.create().uint32(8).uint64(header.generation).uint32(16).uint64(header.request)
    .uint32(24).uint64(header.entry ?? 0).uint32(bodyTag * 8 + 2).bytes(Uint8Array.from(body)).finish();
  return Uint8Array.from(protobuf.Writer.create().uint32(8).uint32(2).uint32(66).bytes(intent).finish());
}

export function badOwnerBoolean(value: Record<string, unknown>): Uint8Array<ArrayBuffer> {
  const type = authoritySchema.lookupType('Owner');
  const bytes = Uint8Array.from([...type.encode(type.create(value)).finish(), 88, 2]);
  return Uint8Array.from(protobuf.Writer.create().uint32(8).uint32(2).uint32(42).bytes(bytes).finish());
}

export function badPublicSeat(sequence: number, extra: readonly number[]): Uint8Array<ArrayBuffer> {
  const type = authoritySchema.lookupType('Character');
  const character = Uint8Array.from([...type.encode(type.create({ x: 0.9, pose: 1, gender: 1, age: 30, kimono: 'black', belt: 2 })).finish(), ...extra]);
  const peer = protobuf.Writer.create().uint32(8).uint32(7).uint32(18).bytes(character).finish();
  const players = protobuf.Writer.create().uint32(18).bytes(peer).uint32(32).uint64(sequence).uint32(40).uint64(1).finish();
  return Uint8Array.from(protobuf.Writer.create().uint32(8).uint32(2).uint32(26).bytes(players).finish());
}

// --- authority-client ---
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
  messages(): AuthorityFrame[] { return this.sent.map((bytes) => decode(bytes, 'Client')); }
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

// --- authority-peer ---
export type Observation = Pick<Peer, 'bytes' | 'closeCode'>;
type Connector = { connect(): Promise<Peer> };
const cache = new WeakMap<Observation, AuthorityFrame[]>();

export function frames(peer: Observation): AuthorityFrame[] {
  const decoded = cache.get(peer) ?? [];
  for (let index = decoded.length; index < peer.bytes.length; index += 1) {
    const bytes = peer.bytes[index]; assert(bytes !== undefined);
    decoded.push(decode(bytes));
  }
  cache.set(peer, decoded);
  return decoded;
}
export function owner(peer: Observation): Owner | undefined { return frames(peer).filter((value) => value.ownerSnapshot !== undefined).at(-1)?.ownerSnapshot; }
export function send(peer: Peer, value: Record<string, unknown>): void { peer.socket.send(encode('Client', value)); }

export async function open(fixture: Connector, seed: Record<string, unknown> = SEED): Promise<Peer> {
  const peer = await fixture.connect();
  send(peer, { openGame: { create: { ...seed, startNonce: randomBytes(32) } } });
  await expect.poll(() => peer.closeCode !== undefined || frames(peer).some((value) => value.openResult !== undefined), { timeout: 2_000, interval: 10 }).toBe(true);
  const all = frames(peer);
  const result = all.find((value) => value.openResult !== undefined)?.openResult;
  const state = owner(peer);
  const session = all.filter((value) => value.session !== undefined).at(-1)?.session;
  expect({ status: result?.status, generation: result?.generation, complete: state?.inventory !== undefined && state.core !== undefined && state.actor !== undefined && state.place !== undefined && state.profile !== undefined,
    correlated: state !== undefined && result !== undefined && state.generation === result.generation && state.sequence >= (result.ownerSequence ?? 0) && session?.generation === state.generation,
    close: peer.closeCode }, 'a real v2 OpenGame must establish complete correlated ownership, not a legacy policy close')
    .toMatchObject({ status: 1, generation: expect.any(Number), complete: true, correlated: true, close: undefined });
  assert(state !== undefined);
  expect(state.generation).toBeGreaterThan(0);
  expect(state.sequence).toBeGreaterThan(0);
  return peer;
}

export async function intent(peer: Peer, body: Record<string, unknown>, interval = 10): Promise<Result> {
  const before = owner(peer); assert(before !== undefined);
  const request = (before.appliedRequest ?? 0) + 1;
  send(peer, { intent: { generation: before.generation, request, entry: before.entry ?? 0, ...body } });
  await expect.poll(() => {
    const result = frames(peer).find((value) => value.intentResult?.generation === before.generation && value.intentResult.request === request)?.intentResult;
    const state = owner(peer);
    return peer.closeCode !== undefined || (result !== undefined && state !== undefined && state.sequence >= result.ownerSequence && (state.appliedRequest ?? 0) >= request);
  }, { timeout: 2_000, interval }).toBe(true);
  const result = frames(peer).find((value) => value.intentResult?.generation === before.generation && value.intentResult.request === request)?.intentResult;
  assert(result !== undefined, 'the current owner must receive its correlated intent result');
  expect(peer.closeCode).toBeUndefined();
  return result;
}

export async function resume(fixture: Connector, previous: Observation): Promise<Peer> {
  const current = owner(previous); assert(current !== undefined);
  const credential = frames(previous).find((value) => value.ownerSnapshot?.resumeCredential !== undefined)?.ownerSnapshot?.resumeCredential;
  assert(credential !== undefined && credential.length === 32, 'attach supplies a private recovery capability');
  const peer = await fixture.connect();
  send(peer, { openGame: { resume: { credential, confirmedSequence: current.sequence } } });
  await expect.poll(() => peer.closeCode !== undefined || frames(peer).some((value) => value.openResult !== undefined)).toBe(true);
  const result = frames(peer).find((value) => value.openResult !== undefined)?.openResult;
  const state = owner(peer);
  expect({ status: result?.status, ready: state !== undefined && state.generation === result?.generation && state.sequence >= (result?.ownerSequence ?? 0), close: peer.closeCode })
    .toMatchObject({ status: 2, ready: true, close: undefined });
  assert(state !== undefined);
  expect(state.generation).toBeGreaterThan(current.generation);
  expect(state.inventory).toEqual(current.inventory);
  return peer;
}

// --- pose-codec ---
const poseSchema = protobuf.parse(`syntax = "proto3";
message Character {
  optional double x = 1; uint32 pose = 2; uint32 gender = 3; uint32 age = 4;
  string kimono = 5; uint32 push_up_ms = 6; bool busy = 7;
  optional uint32 belt = 8; optional uint32 seat = 9;
}
message Here { string place = 1; uint64 entry = 2; Character character = 3; }
message Join { optional double solo_time_ms = 1; }
message Away {}
message GiveFive { uint64 to = 1; }
message ClientFrame {
  uint32 version = 1;
  oneof payload { Join join = 2; Here here = 4; Away away = 5; GiveFive five = 6; }
}
message OtherPlayer { uint64 id = 1; Character character = 2; }
message Players { uint64 entry = 1; repeated OtherPlayer players = 2; }
message Session { string epoch = 1; uint64 sequence = 2; uint32 mode = 3; optional double game_time_ms = 4; }
message TakeFive { uint64 entry = 1; uint64 from = 2; }
message ServerFrame {
  uint32 version = 1;
  oneof payload { Session session = 2; Players players = 3; TakeFive five = 4; }
}`).root;

export const POSE_CLIENT = poseSchema.lookupType('ClientFrame');
export const POSE_SERVER = poseSchema.lookupType('ServerFrame');
export const POSE_CHARACTER = { x: 0.25, pose: 1, gender: 1, age: 8, kimono: 'black', belt: 2 } as const;
export const POSE_POSE_CHARACTER = { x: 0.25, pose: 1, gender: 1, age: 8, kimono: 'black', belt: 2 } as const;
export const POSE_POSE_EPOCH = '0123456789abcdef0123456789abcdef';

export type PoseFrame = {
  here?: { place: string; entry?: number; character: { x: number; pose: number; seat?: number; busy?: boolean } };
  players?: { entry?: number; players?: { id: number; character: { x: number; pose: number; seat?: number; busy?: boolean } }[] };
  five?: { from?: number };
};

export function poseFrame(type: protobuf.Type, value: Record<string, unknown>): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(type.encode(type.create({ version: 1, ...value })).finish());
}

export function readPose(bytes: Uint8Array, type = POSE_SERVER): PoseFrame {
  return type.toObject(type.decode(bytes), { longs: Number });
}

export function malformedSeatFrame(direction: 'client' | 'server', extra: readonly number[]): Uint8Array<ArrayBuffer> {
  const type = poseSchema.lookupType('Character');
  const character = Uint8Array.from([...type.encode(type.create({ ...POSE_CHARACTER, x: 0.9 })).finish(), ...extra]);
  if (direction === 'client') {
    const here = protobuf.Writer.create().uint32(10).string('firstTrain').uint32(26).bytes(character).finish();
    return Uint8Array.from(protobuf.Writer.create().uint32(8).uint32(1).uint32(34).bytes(here).finish());
  }
  const peer = protobuf.Writer.create().uint32(8).uint32(7).uint32(18).bytes(character).finish();
  const players = protobuf.Writer.create().uint32(18).bytes(peer).finish();
  return Uint8Array.from(protobuf.Writer.create().uint32(8).uint32(1).uint32(26).bytes(players).finish());
}

// --- public-browser ---
export async function attachBrowser(fixture: PublicFixture, previous: Peer) {
  const before = state(previous);
  const credential = frames(previous).find((value) => value.ownerSnapshot?.resumeCredential !== undefined)?.ownerSnapshot?.resumeCredential;
  assert(credential !== undefined && credential.length === 32);
  const store = new Map<string, string>([['gladius.authority', JSON.stringify({ format: 1, kind: 'attached', generation: before.generation,
    confirmedSequence: before.sequence, credential: Buffer.from(credential).toString('base64url') })]]);
  const observations: Observation[] = [];
  const sockets: WebSocket[] = [];
  const transmitted: { observation: Observation; generation: number; request: number; after: number }[] = [];
  const NativeSocket = globalThis.WebSocket;
  class CapturedSocket extends NativeSocket {
    private readonly observation: Observation = { bytes: [], closeCode: undefined };
    constructor(url: string | URL, protocols?: string | string[]) {
      super(url, protocols);
      this.binaryType = 'arraybuffer';
      const observation = this.observation;
      observations.push(observation); sockets.push(this);
      this.addEventListener('message', ({ data }: MessageEvent<unknown>) => {
        assert(data instanceof ArrayBuffer, 'the real browser receives binary production frames');
        observation.bytes.push(new Uint8Array(data));
      });
      this.addEventListener('close', (event) => { observation.closeCode = event.code; });
    }
    override send(data: Parameters<WebSocket['send']>[0]): void {
      const sent = data instanceof Uint8Array ? decode(data, 'Client').intent : undefined;
      if (sent !== undefined) transmitted.push({ observation: this.observation, generation: Number(sent.generation ?? 0), request: Number(sent.request ?? 0), after: this.observation.bytes.length });
      super.send(data);
    }
  }
  const settled = (): boolean => transmitted.every((sent) => sent.observation.closeCode !== undefined
    || frames(sent.observation).slice(sent.after).some((frame) => frame.intentResult?.generation === sent.generation && frame.intentResult.request === sent.request));
  vi.stubGlobal('sessionStorage', { getItem: (key: string) => store.get(key) ?? null, setItem: (key: string, value: string) => { store.set(key, value); }, removeItem: (key: string) => { store.delete(key); } });
  vi.stubGlobal('location', new URL(fixture.address));
  vi.stubGlobal('WebSocket', CapturedSocket);
  const clock = new GameClock();
  const session = serverMeeting(clock);
  call(session, 'initialize', { soloTimeMs: before.gameTimeMs,
    profile: { gender: 'girl', age: 8, kimono: 'black', belt: 'white', homeStop: 'varketili', floor: 1 },
    inventory: { slots: [undefined, undefined, undefined, undefined] } });
  session.start();
  await expect.poll(() => observations.some((value) => value.closeCode !== undefined || frames(value).some((frame) => frame.openResult !== undefined)), { timeout: 2_000, interval: 1 }).toBe(true);
  const observation = observations.at(-1); assert(observation !== undefined);
  await expect.poll(() => call(session, 'authority'), { timeout: 2_000, interval: 1 }).toMatchObject({ kind: 'ready' });
  expect(owner(observation)?.place.instance).toBe(before.place.instance);
  expect(owner(observation)?.generation).toBeGreaterThan(before.generation);
  return {
    session, clock, observation,
    socket: (): WebSocket => { const socket = sockets.at(-1); assert(socket !== undefined); return socket; },
    intent: async (value: Record<string, unknown>): Promise<number> => {
      await expect.poll(settled, { timeout: 2_000, interval: 1 }).toBe(true);
      const after = frames(observation).length;
      const request = call(session, 'sendIntent', value);
      assert(typeof request === 'number' && request > 0, 'the real managed queue accepts the current action');
      await expect.poll(() => {
        const current = owner(observation);
        const result = frames(observation).slice(after).find((frame) => current !== undefined && frame.intentResult !== undefined && frame.intentResult.generation === current.generation && frame.intentResult.request === request)?.intentResult;
        return result !== undefined && current !== undefined && result.status === 1 && current.sequence >= result.ownerSequence && (current.appliedRequest ?? 0) >= request;
      }, { timeout: 2_000, interval: 1 }).toBe(true);
      return request;
    },
    close: async (): Promise<void> => {
      session.destroy();
      await expect.poll(() => sockets.every((socket) => socket.readyState === NativeSocket.CLOSED), { timeout: 2_000 }).toBe(true);
    },
  };
}

// --- public-route ---
export function state(peer: Observation): Owner {
  const value = owner(peer);
  assert(value !== undefined, 'legal public setup uses a confirmed authoritative owner');
  return value;
}

export async function publicOpen(fixture: PublicFixture, profile: Record<string, unknown> = {}, soloTimeMs = 480_000): Promise<Peer> {
  const peer = await open(fixture, { soloTimeMs, profile: { ...PROFILE, age: 8, ...profile }, inventory: { slots: [] } });
  fixture.requireClock();
  expect(state(peer).place.room).toBe('bedroom');
  return peer;
}

export async function tick(fixture: PublicFixture, peers: readonly Observation[], ms: number): Promise<void> {
  expect(peers.every((peer) => (state(peer).actor.direction ?? 0) === 0 || [3, 4, 5].includes(state(peer).core.club?.phase ?? 0)), 'long waits have stopped input or an actual automatic club course').toBe(true);
  const before = peers.map((peer) => state(peer).gameTimeMs);
  await fixture.advance(ms);
  await expect.poll(() => peers.every((peer, index) => state(peer).gameTimeMs >= (before[index] ?? Infinity) + ms / 3 - 1), { timeout: 2_000, interval: 1 }).toBe(true);
}

export async function until(fixture: PublicFixture, peers: readonly Observation[], params: { ready: () => boolean; budgetMs: number; stepMs: number; why: string }): Promise<void> {
  for (let elapsed = 0; elapsed < params.budgetMs && !params.ready(); elapsed += params.stepMs) {
    await tick(fixture, peers, Math.min(params.stepMs, params.budgetMs - elapsed));
  }
  expect(params.ready(), params.why).toBe(true);
}

const runningPlatformPeers = new WeakSet<Peer>();

export async function walk(fixture: PublicFixture, peer: Peer, point: { x: number; reach: number }): Promise<void> {
  expect(Number.isFinite(point.x) && point.reach > 0).toBe(true);
  const runLongApproaches = runningPlatformPeers.has(peer);
  for (let step = 0; step < 400; step += 1) {
    const before = state(peer);
    const goal = Math.max(before.place.minX ?? 0, Math.min(before.place.maxX ?? 0, point.x));
    expect(Math.abs(goal - point.x) < point.reach, 'the actual profile/collider and descriptor must permit this target approach').toBe(true);
    const distance = goal - before.actor.worldX;
    if (Math.abs(before.actor.worldX - point.x) < point.reach) {
      expect(await intent(peer, { move: { direction: 0 } }, 1)).toMatchObject({ status: 1 });
      expect(Math.abs(state(peer).actor.worldX - point.x)).toBeLessThan(point.reach);
      return;
    }
    const direction = distance > 0 ? 1 : -1;
    const running = runLongApproaches && Math.abs(distance) > 200;
    if (running) {
      expect(await combatSubmit(peer, { body: { case: 'move', value: { direction, running: true } } })).toMatchObject({ status: 1 });
    } else {
      expect(await intent(peer, { move: { direction } }, 1)).toMatchObject({ status: 1 });
    }
    const speed = running
      ? runningGait(personGait(before.profile.gender === 2 ? 'boy' : 'girl', before.profile.age)).walkSpeed
      : before.profile.age === 50 && before.profile.gender === 2 ? 60 : before.profile.age === 8 && before.profile.gender === 1 ? 184 : 276;
    await fixture.advance(Math.max(1, Math.min(200, Math.floor(Math.abs(distance) * 1000 / speed))));
    expect(await intent(peer, { move: { direction } }, 1)).toMatchObject({ status: 1 });
    expect(Math.abs(state(peer).actor.worldX - before.actor.worldX), 'an eligible legal approach must make actual server progress').toBeGreaterThan(0);
  }
  assert.fail('the real descriptor/gait route exceeds its finite movement sampling budget');
}

export async function approach(fixture: PublicFixture, peer: Peer, id: string): Promise<void> {
  const target = state(peer).place.targets?.find((value) => value.id === id);
  assert(target !== undefined, `the actual scoped place descriptor must expose ${id}`);
  await walk(fixture, peer, { x: target.centerX ?? 0, reach: target.reach });
}

export async function useTarget(fixture: PublicFixture, peer: Peer, id: string): Promise<void> {
  await approach(fixture, peer, id);
  const target = state(peer).place.targets?.find((value) => value.id === id);
  expect(target?.enabled, `the actual ${id} target must be eligible`).toBe(true);
  expect(await intent(peer, { useTarget: { targetId: target?.id } }, 1)).toMatchObject({ status: 1 });
}

export async function through(fixture: PublicFixture, peer: Peer, id: string, room: string, durationMs = 500): Promise<void> {
  const before = state(peer);
  await useTarget(fixture, peer, id);
  const captured = state(peer).core.transition;
  assert(captured !== undefined && captured.target === id, 'a legal door captures its real server transition before the wait');
  await tick(fixture, [peer], durationMs);
  await expect.poll(() => ({ room: state(peer).place.room, instance: state(peer).place.instance, entry: state(peer).entry ?? 0 }), { timeout: 2_000, interval: 1 })
    .toMatchObject({ room, instance: captured.destination, entry: expect.any(Number) });
  expect(state(peer).entry ?? 0).toBeGreaterThan(before.entry ?? 0);
}

export async function commonArea(fixture: PublicFixture, peer: Peer): Promise<void> {
  await through(fixture, peer, 'toiletDoor', 'toilet');
  await useTarget(fixture, peer, 'wardrobe');
  await useTarget(fixture, peer, 'kimono');
  expect(state(peer).actor.kimonoOn).toBe(true);
  await through(fixture, peer, 'leftDoor', 'bedroom');
  await through(fixture, peer, 'door', 'hall');
  await through(fixture, peer, 'door', 'kitchen');
  await through(fixture, peer, 'door', 'corridor');
  await approach(fixture, peer, 'door');
  const lift = state(peer).place.lift;
  assert(lift !== undefined, 'the actual qualified common-area descriptor includes the physical lift');
  if (!lift.doorsOpen || (lift.currentFloor ?? 0) !== state(peer).profile.floor) {
    expect(await intent(peer, { useTarget: { targetId: 'door' } }, 1)).toMatchObject({ status: 1 });
    await until(fixture, [peer], { ready: () => state(peer).place.lift?.doorsOpen === true && (state(peer).place.lift?.currentFloor ?? 0) === state(peer).profile.floor,
      budgetMs: 6000, stepMs: 1000, why: 'the real lift completes its empty pickup before explicit boarding' });
  }
  expect(await intent(peer, { useTarget: { targetId: 'door' } }, 1)).toMatchObject({ status: 1 });
  await until(fixture, [peer], { ready: () => state(peer).place.room === 'ground',
    budgetMs: 6500, stepMs: 250, why: 'the real occupied lift completes boarding, travel and automatic arrival' });
  expect(state(peer).place.room).toBe('ground');
  expect(state(peer).actor.kimonoOn).toBe(true);
}

export async function platform(fixture: PublicFixture, peer: Peer, station: string, { runLongApproaches = false } = {}): Promise<void> {
  if (runLongApproaches) runningPlatformPeers.add(peer);
  try {
    await commonArea(fixture, peer);
    await through(fixture, peer, 'leftDoor', 'street');
    await through(fixture, peer, 'door', station);
  } finally {
    if (runLongApproaches) runningPlatformPeers.delete(peer);
  }
}

export async function board(fixture: PublicFixture, peers: readonly Peer[], room: string, instance?: string): Promise<void> {
  for (const peer of peers) await approach(fixture, peer, 'trainDoor');
  await until(fixture, peers, { ready: () => peers.every((peer) => {
    const place = state(peer).place;
    if (place.targets?.some((target) => target.id === 'trainDoor' && target.enabled === true) !== true) return false;
    const journey = place.journey ?? snapshot(peer)?.world?.journey;
    assert(journey !== undefined, 'an enabled actual train door needs its real journey/deadline observation');
    return journey.train === room && journey.doorsOpen === true && journey.nextEventGameMs - state(peer).gameTimeMs >= 500 / 3;
  }), budgetMs: 30_000, stepMs: 1000, why: 'the next real enabled boarding window must permit the requested ordinary train route' });
  const destinations: string[] = [];
  for (const peer of peers) {
    expect(await intent(peer, { useTarget: { targetId: 'trainDoor' } }, 1)).toMatchObject({ status: 1 });
    const transition = state(peer).core.transition;
    assert(transition !== undefined && transition.target === 'trainDoor');
    if (instance !== undefined) expect(transition.destination, 'late boarding must capture the same actual run, not merely its room name').toBe(instance);
    destinations.push(transition.destination);
  }
  expect(new Set(destinations).size).toBe(1);
  await tick(fixture, peers, 500);
  await expect.poll(() => peers.every((peer, index) => state(peer).place.room === room && state(peer).place.instance === destinations[index]), { timeout: 2_000, interval: 1 }).toBe(true);
}

export async function sit(fixture: PublicFixture, peer: Peer, seatNumber: number): Promise<number> {
  const seat = state(peer).place.seats?.find((value) => value.seat === seatNumber);
  assert(seat?.anchor !== undefined, 'the exact requested seat needs an actual canonical anchor');
  expect(seat.occupant ?? 0, `the actual route must provide a bounded legitimate seat${seatNumber} opportunity; no NPC removal or random retry`).toBe(0);
  await walk(fixture, peer, { x: seat.anchor.worldX ?? 0, reach: 75 });
  expect(state(peer).place.seats?.find((value) => value.seat === seatNumber)?.occupant ?? 0, 'the exact seat stays available through the real approach').toBe(0);
  const standingX = state(peer).actor.worldX;
  expect(await intent(peer, { sit: { seat: seatNumber } }, 1)).toMatchObject({ status: 1 });
  expect(state(peer).actor).toMatchObject({ pose: 4, seat: seatNumber });
  return standingX;
}

export function snapshot(peer: Observation) {
  const current = state(peer);
  return frames(peer).filter((value) => value.players?.generation === current.generation && (value.players.entry ?? 0) === (current.entry ?? 0)).at(-1)?.players;
}

export function onlyPeer(peer: Observation) {
  const players = snapshot(peer)?.players;
  assert(players !== undefined && players.length === 1, 'this real isolated public fixture has one reciprocal peer');
  const player = players[0]; assert(player !== undefined);
  return player;
}

export async function reciprocal(first: Observation, second: Observation): Promise<void> {
  await expect.poll(() => snapshot(first)?.players?.length === 1 && snapshot(second)?.players?.length === 1, { timeout: 2_000, interval: 1 }).toBe(true);
  expect(state(first).place.instance).toBe(state(second).place.instance);
  expect(onlyPeer(first).id).not.toBe(onlyPeer(second).id);
}

export async function readyClub(fixture: PublicFixture, peer: Peer): Promise<void> {
  await until(fixture, [peer], { ready: () => state(peer).core.club?.phase === 6, budgetMs: 120_000, stepMs: 60_000,
    why: 'actual greeting, warm-up and gathering finish before club eligibility; QA never sets a ready flag' });
}

// --- world-domains-codec ---
const domainSchema = protobuf.parse(`syntax = "proto3";
message Profile { uint32 gender=1; uint32 age=2; string kimono=3; optional uint32 belt=4; string home_stop=5; uint32 floor=6; }
message WholeBottle { uint32 remaining_sips=1; }
message KitchenWaterSeed { uint32 remaining_sips=1; }
message Slot { uint32 index=1; string item=2; optional string source_id=3; oneof details { WholeBottle water_bottle=70; } }
message ItemUse { uint32 slot=1; uint32 elapsed_ms=2; }
message InventorySeed { repeated Slot slots=1; optional uint32 selected=2; ItemUse using=3; KitchenWaterSeed kitchen_water=70; }
message InventoryState { repeated Slot slots=1; optional uint32 selected=2; ItemUse using=3; }
message Create { double solo_time_ms=1; Profile profile=2; InventorySeed inventory=3; bytes start_nonce=4; }
message ResumeGame { bytes credential=1; uint64 confirmed_sequence=2; }
message OpenGame { oneof request { Create create=1; ResumeGame resume=2; } }
message Move { sint32 direction=1; }
message Empty {}
message UseTarget { string target_id=1; }
message Sit { uint32 seat=1; }
message SelectSlot { uint32 slot=1; }
message UseSelected { uint32 action=1; }
message EditProfile { Profile profile=1; }
message ReturnSource { string source_id=1; }
message Five { uint64 to=1; }
message Club { uint32 action=1; optional uint32 move=2; }
message ShopBuy { uint32 sku=1; }
message ShopReturn { string source_id=1; }
message SchoolUseTarget { uint64 expected_revision=1; string target_id=2; }
message SchoolAnswer { uint64 expected_revision=1; optional uint32 answer_index=2; }
message SchoolContinue { uint64 expected_revision=1; }
message SchoolChoose { uint64 expected_revision=1; uint32 move=2; }
message SchoolReplay { uint64 expected_revision=1; }
message SchoolClose { uint64 expected_revision=1; }
message SchoolServe { uint64 expected_revision=1; uint32 snack=2; }
message SchoolReview { uint64 expected_revision=1; }
message Intent { uint64 generation=1; uint64 request=2; uint64 entry=3;
 oneof body { Move move=10; Empty jump=11; UseTarget use_target=12; Sit sit=13; Empty stand=14;
 SelectSlot select_slot=15; UseSelected use_selected=16; Empty pause=17; Empty resume=18;
 EditProfile edit_profile=19; ReturnSource return_source=40; Five give_five=41; Club club=43;
 ShopBuy shop_buy=50; ShopReturn shop_return=51;
 SchoolUseTarget school_use_target=60; SchoolAnswer school_answer=61; SchoolContinue school_continue=62;
 SchoolChoose school_choose=63; SchoolReplay school_replay=64; SchoolClose school_close=65;
 SchoolServe school_serve=66; SchoolReview school_review=67;
 Empty hydration_drink=70; Empty hydration_refill=71; Empty hydration_suspend=72; Empty hydration_continue=73; } }
message Ack { uint64 generation=1; uint64 sequence=2; }
message Client { uint32 version=1; oneof payload { OpenGame open_game=7; Intent intent=8; Ack owner_ack=9; } }
message Session { string epoch=1; uint64 sequence=2; uint32 mode=3; optional double game_time_ms=4; uint64 generation=5; }
message Box { double x=1; double y=2; double width=3; double height=4; }
message Target { string id=1; Box bounds=2; double center_x=3; double center_y=4; double reach=5; uint32 reach_kind=6; bool enabled=7; }
message Anchor { double world_x=1; double floor_y=2; }
message Seat { uint32 seat=1; uint32 occupant=2; optional uint64 public_player_id=3; optional uint32 npc=4; Anchor anchor=5; }
message Journey { string train=1; string current_stop=3; bool doors_open=4; double next_event_game_ms=5; }
message PublicMotion { uint32 kind=1; uint32 elapsed_ms=2; uint32 duration_ms=3; double floor_y=4; double size_share=5; }
message Npc { uint32 id=1; string picture=2; double world_x=3; optional uint32 seat=4; PublicMotion motion=5; }
message Lift { uint64 trip=1; sint32 from_floor=2; sint32 to_floor=3; sint32 current_floor=4; uint32 remaining_ms=5; bool doors_open=6; }
message Place { string room=1; string instance=2; double width=3; double floor_y=4; repeated Target targets=5; repeated Seat seats=6;
 Journey journey=7; repeated Npc npcs=8; double min_x=9; double max_x=10; Lift lift=11; }
message Actor { double world_x=1; double floor_y=2; uint32 pose=3; optional uint32 seat=4; sint32 direction=5;
 uint32 jump_ms=6; uint32 push_up_ms=7; bool kimono_on=8; }
message Source { string source_id=1; bool owned=2; bool open=3; optional double ready_at_game_ms=4; }
message Activity { string id=1; uint32 elapsed_ms=2; uint32 phase=3; uint32 progress=4; }
message SchoolState { uint64 revision=1; optional uint64 programme_day=2; uint32 arrival=3; optional uint32 completed=4;
 uint32 area=5; uint32 return_route=6; uint32 entry_area=7; uint32 phase=8; optional uint32 lesson_index=9;
 optional uint32 answer_index=10; optional uint32 correct_count=11; optional uint32 move=12; optional double elapsed_ms=13;
 bool revision_mode=14; bool serving=15; }
message HydrationState { uint32 phase=1; optional double elapsed_game_ms=2; uint32 sips=3; optional double remaining_game_ms=4;
 optional uint32 kitchen_returned_sips=5; bool view_suspended=6; uint64 illness_sequence=7; }
message DomainState { oneof value { SchoolState school=60; HydrationState hydration=70; } }
message Rest { uint32 kind=1; double pre_rest_x=2; bool toilet_open=3; }
message Cooking { uint32 dish=1; double ready_at_game_ms=2; }
message Restaurant { uint32 step=1; repeated uint32 dishes=2; uint32 left_ms=3; }
message Practice { uint32 phase=1; uint32 elapsed_ms=2; uint32 correct_count=3; uint32 feedback=4; optional uint32 move=5; }
message ClubState { uint32 phase=1; uint32 push_ups=2; uint32 repeat_ms=3; uint32 warm_up_ms=4; double from_x=5;
 uint32 gather_ms=6; uint32 greeting_ms=7; Practice practice=8; }
message Wash { uint32 part=1; uint32 elapsed_ms=2; }
message Door { uint32 kind=1; string target=2; string destination=3; uint32 elapsed_ms=4; sint32 from_floor=5;
 sint32 to_floor=6; bool late=7; Anchor arrival=8; optional uint32 portal_origin=9; }
message RetainedTrain { string train=1; uint64 origin_game_ms=2; string stop=3; double remaining_open_game_ms=4; bool publishable=5; }
message Navigation { uint32 origin=1; RetainedTrain retained_train=2; }
message Core { Rest rest=1; repeated uint32 holders=2; Cooking cooking=3; Restaurant restaurant=4; ClubState club=5;
 Wash wash=6; Door transition=7; Navigation navigation=8; }
message Owner { uint64 generation=1; uint64 sequence=2; uint64 applied_request=3; uint64 entry=4; double game_time_ms=5;
 Place place=6; Actor actor=7; InventoryState inventory=8; repeated Source sources=9; repeated Activity activities=10;
 bool paused=11; optional bytes resume_credential=12; repeated DomainState domains=13; Profile profile=14; Core core=15; }
message Result { uint64 generation=1; uint64 request=2; uint32 status=3; optional uint32 refusal=4; uint64 owner_sequence=5; }
message OpenResult { uint32 status=1; uint64 generation=2; uint64 owner_sequence=3; }
message Character { optional double x=1; uint32 pose=2; uint32 gender=3; uint32 age=4; string kimono=5;
 uint32 push_up_ms=6; bool busy=7; optional uint32 belt=8; optional uint32 seat=9; PublicMotion motion=10; }
message Other { uint64 id=1; Character character=2; }
message Players { uint64 entry=1; repeated Other players=2; Place world=3; uint64 sequence=4; uint64 generation=5; }
message TakeFive { uint64 entry=1; uint64 from=2; uint64 generation=3; uint64 public_sequence=4; }
message Server { uint32 version=1; oneof payload { Session session=2; Players players=3; TakeFive five=4;
 Owner owner_snapshot=5; Result intent_result=6; OpenResult open_result=7; } }
`).root;

export type DomainSlot = {
  index: number;
  item: string;
  sourceId?: string;
  waterBottle?: { remainingSips: number };
};

export type SchoolDomainState = {
  revision: number;
  programmeDay?: number;
  arrival: number;
  completed?: number;
  area: number;
  returnRoute: number;
  entryArea: number;
  phase: number;
  lessonIndex?: number;
  answerIndex?: number;
  correctCount?: number;
  move?: number;
  elapsedMs?: number;
  revisionMode?: boolean;
  serving?: boolean;
};

export type HydrationDomainState = {
  phase: number;
  elapsedGameMs?: number;
  sips?: number;
  remainingGameMs?: number;
  kitchenReturnedSips?: number;
  viewSuspended?: boolean;
  illnessSequence?: number;
};

export type DomainOwner = {
  generation: number;
  sequence: number;
  appliedRequest?: number;
  entry?: number;
  gameTimeMs: number;
  place: {
    room: string;
    instance: string;
    width: number;
    floorY: number;
    minX: number;
    maxX: number;
    targets?: { id: string; centerX: number; centerY: number; reach: number; reachKind?: number; enabled?: boolean }[];
    seats?: { seat: number; occupant?: number; publicPlayerId?: number; npc?: number; anchor?: { worldX: number; floorY: number } }[];
    journey?: { train: string; currentStop: string; doorsOpen?: boolean; nextEventGameMs: number };
  };
  actor: { worldX: number; floorY: number; pose: number; seat?: number; direction?: number; kimonoOn?: boolean };
  inventory: { slots?: DomainSlot[]; selected?: number; using?: { slot?: number; elapsedMs?: number } };
  domains?: { school?: SchoolDomainState; hydration?: HydrationDomainState }[];
  core: { transition?: { kind: number; target: string; destination: string; elapsedMs?: number } };
  paused?: boolean;
  profile: { gender: number; age: number; kimono: string; belt?: number; homeStop: string; floor: number };
};

export type DomainResult = { generation: number; request: number; status: number; refusal?: number; ownerSequence: number };

export type DomainFrame = {
  version?: number;
  session?: { epoch: string; sequence: number; mode: number; gameTimeMs: number; generation?: number };
  ownerSnapshot?: DomainOwner;
  openResult?: { status: number; generation?: number; ownerSequence?: number };
  intentResult?: DomainResult;
  players?: { entry?: number; sequence?: number; generation?: number; world?: DomainOwner['place']; players?: { id: number; character: Record<string, unknown> }[] };
};

const domainCache = new WeakMap<Observation, DomainFrame[]>();

export function encodeDomain(side: 'Client' | 'Server', value: Record<string, unknown>): Uint8Array<ArrayBuffer> {
  const type = domainSchema.lookupType(side);
  return Uint8Array.from(type.encode(type.create({ version: 2, ...value })).finish());
}

export function decodeDomain(bytes: Uint8Array, side = 'Server'): DomainFrame {
  const type = domainSchema.lookupType(side);
  const value: DomainFrame = type.toObject(type.decode(bytes), { longs: Number, bytes: Array, arrays: true });
  for (const slot of value.ownerSnapshot?.inventory?.slots ?? []) {
    if (slot.index === undefined) slot.index = 0;
    if (slot.waterBottle !== undefined && slot.waterBottle.remainingSips === undefined) {
      slot.waterBottle.remainingSips = 0;
    }
  }
  return value;
}

export function domainFrames(peer: Observation): DomainFrame[] {
  const decoded = domainCache.get(peer) ?? [];
  for (let index = decoded.length; index < peer.bytes.length; index += 1) {
    const bytes = peer.bytes[index];
    assert(bytes !== undefined);
    decoded.push(decodeDomain(bytes));
  }
  domainCache.set(peer, decoded);
  return decoded;
}

export function domainOwner(peer: Observation): DomainOwner | undefined {
  return domainFrames(peer).filter((value) => value.ownerSnapshot !== undefined).at(-1)?.ownerSnapshot;
}

export function sendDomain(peer: Peer, value: Record<string, unknown>): void {
  peer.socket.send(encodeDomain('Client', value));
}

export type OpenSeedOptions = {
  readonly profile?: Record<string, unknown>;
  readonly inventory?: Record<string, unknown>;
  readonly soloTimeMs?: number;
};

export async function domainOpen(fixture: PublicFixture, options: OpenSeedOptions = {}): Promise<Peer> {
  const peer = await fixture.connect();
  sendDomain(peer, {
    openGame: {
      create: {
        soloTimeMs: options.soloTimeMs ?? 480_000,
        profile: { ...PROFILE, age: 8, ...options.profile },
        inventory: options.inventory ?? { slots: [] },
        startNonce: randomBytes(32),
      },
    },
  });
  await expect.poll(() => peer.closeCode !== undefined || domainFrames(peer).some((value) => value.openResult !== undefined), { timeout: 2_000, interval: 10 }).toBe(true);
  const all = domainFrames(peer);
  const result = all.find((value) => value.openResult !== undefined)?.openResult;
  const state = domainOwner(peer);
  const session = all.filter((value) => value.session !== undefined).at(-1)?.session;
  expect({
    status: result?.status,
    generation: result?.generation,
    complete: state?.inventory !== undefined && state.core !== undefined && state.actor !== undefined && state.place !== undefined && state.profile !== undefined,
    correlated: state !== undefined && result !== undefined && state.generation === result.generation && state.sequence >= (result.ownerSequence ?? 0) && session?.generation === state.generation,
    close: peer.closeCode,
  }, 'a real v2 OpenGame must establish complete correlated ownership, not a legacy policy close')
    .toMatchObject({ status: 1, generation: expect.any(Number), complete: true, correlated: true, close: undefined });
  assert(state !== undefined);
  expect(state.generation).toBeGreaterThan(0);
  expect(state.sequence).toBeGreaterThan(0);
  fixture.requireClock();
  expect(state.place.room).toBe('bedroom');
  return peer;
}

export async function domainIntent(peer: Peer, body: Record<string, unknown>, interval = 1): Promise<DomainResult> {
  const before = domainOwner(peer);
  assert(before !== undefined);
  const request = (before.appliedRequest ?? 0) + 1;
  sendDomain(peer, { intent: { generation: before.generation, request, entry: before.entry ?? 0, ...body } });
  await expect.poll(() => {
    const result = domainFrames(peer).find((value) => value.intentResult?.generation === before.generation && value.intentResult.request === request)?.intentResult;
    const state = domainOwner(peer);
    return peer.closeCode !== undefined || (result !== undefined && state !== undefined && state.sequence >= result.ownerSequence && (state.appliedRequest ?? 0) >= request);
  }, { timeout: 2_000, interval }).toBe(true);
  const result = domainFrames(peer).find((value) => value.intentResult?.generation === before.generation && value.intentResult.request === request)?.intentResult;
  assert(result !== undefined, 'the current owner must receive its correlated intent result');
  expect(peer.closeCode).toBeUndefined();
  return result;
}

export function schoolOf(peer: Observation): SchoolDomainState | undefined {
  return domainOwner(peer)?.domains?.find((entry) => entry.school !== undefined)?.school;
}

export function hydrationOf(peer: Observation): HydrationDomainState | undefined {
  return domainOwner(peer)?.domains?.find((entry) => entry.hydration !== undefined)?.hydration;
}

export function hasRawText(peer: Observation, needle: string): boolean {
  return peer.bytes.some((frame) => Buffer.from(frame).toString('utf8').includes(needle));
}

// --- roster-codec ---
export type Roster = {
  requestId: number;
  players?: { id: number; name?: string }[];
  nextAfterId?: number;
};

export type RosterFrame = {
  profile?: { name: string };
  rosterRequest?: { requestId: number; afterId?: number };
  roster?: Roster;
};

export function decodeRoster(bytes: Uint8Array, client = false): RosterFrame {
  const type = client ? V1_CLIENT : V1_SERVER;
  return type.toObject(type.decode(bytes), { longs: Number }) as RosterFrame;
}

export function latestRoster(bytes: readonly Uint8Array[], requestId: number): Roster | undefined {
  return bytes.map((value) => decodeRoster(value).roster).filter((page) => page?.requestId === requestId).at(-1);
}

export function sentFrames(values: readonly unknown[]): RosterFrame[] {
  return values.filter((value): value is Uint8Array => value instanceof Uint8Array).map((bytes) => decodeRoster(bytes, true));
}

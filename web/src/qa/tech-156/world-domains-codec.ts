import { randomBytes } from 'node:crypto';
import protobuf from 'protobufjs';
import { assert, expect } from 'vitest';

import type { Peer } from '../shared-time/fixture';
import { PROFILE } from './authority-codec';
import type { Observation } from './authority-peer';
import type { PublicFixture } from './public-fixture';

const schema = protobuf.parse(`syntax = "proto3";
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

const cache = new WeakMap<Observation, DomainFrame[]>();

export function encodeDomain(side: 'Client' | 'Server', value: Record<string, unknown>): Uint8Array<ArrayBuffer> {
  const type = schema.lookupType(side);
  return Uint8Array.from(type.encode(type.create({ version: 2, ...value })).finish());
}

export function decodeDomain(bytes: Uint8Array, side = 'Server'): DomainFrame {
  const type = schema.lookupType(side);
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
  const decoded = cache.get(peer) ?? [];
  for (let index = decoded.length; index < peer.bytes.length; index += 1) {
    const bytes = peer.bytes[index];
    assert(bytes !== undefined);
    decoded.push(decodeDomain(bytes));
  }
  cache.set(peer, decoded);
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

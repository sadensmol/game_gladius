import protobuf from 'protobufjs';

const schema = protobuf.parse(`syntax = "proto3";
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
export type Frame = {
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
  const type = schema.lookupType(side);
  return Uint8Array.from(type.encode(type.create({ version: 2, ...value })).finish());
}

export function decode(bytes: Uint8Array, side = 'Server'): Frame {
  const type = schema.lookupType(side);
  const value: Frame = type.toObject(type.decode(bytes), { longs: Number, bytes: Array, arrays: true });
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
  const type = schema.lookupType('Owner');
  const bytes = Uint8Array.from([...type.encode(type.create(value)).finish(), 88, 2]);
  return Uint8Array.from(protobuf.Writer.create().uint32(8).uint32(2).uint32(42).bytes(bytes).finish());
}

export function badPublicSeat(sequence: number, extra: readonly number[]): Uint8Array<ArrayBuffer> {
  const type = schema.lookupType('Character');
  const character = Uint8Array.from([...type.encode(type.create({ x: 0.9, pose: 1, gender: 1, age: 30, kimono: 'black', belt: 2 })).finish(), ...extra]);
  const peer = protobuf.Writer.create().uint32(8).uint32(7).uint32(18).bytes(character).finish();
  const players = protobuf.Writer.create().uint32(18).bytes(peer).uint32(32).uint64(sequence).uint32(40).uint64(1).finish();
  return Uint8Array.from(protobuf.Writer.create().uint32(8).uint32(2).uint32(26).bytes(players).finish());
}

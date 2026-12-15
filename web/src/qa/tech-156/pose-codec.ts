import protobuf from 'protobufjs';

const schema = protobuf.parse(`syntax = "proto3";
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

export const CLIENT = schema.lookupType('ClientFrame');
export const SERVER = schema.lookupType('ServerFrame');
export const CHARACTER = { x: 0.25, pose: 1, gender: 1, age: 8, kimono: 'black', belt: 2 } as const;
export const EPOCH = '0123456789abcdef0123456789abcdef';

export type PoseFrame = {
  here?: { place: string; entry?: number; character: { x: number; pose: number; seat?: number; busy?: boolean } };
  players?: { entry?: number; players?: { id: number; character: { x: number; pose: number; seat?: number; busy?: boolean } }[] };
  five?: { from?: number };
};

export function frame(type: protobuf.Type, value: Record<string, unknown>): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(type.encode(type.create({ version: 1, ...value })).finish());
}

export function read(bytes: Uint8Array, type = SERVER): PoseFrame {
  return type.toObject(type.decode(bytes), { longs: Number });
}

export function malformedSeatFrame(direction: 'client' | 'server', extra: readonly number[]): Uint8Array<ArrayBuffer> {
  const type = schema.lookupType('Character');
  const character = Uint8Array.from([...type.encode(type.create({ ...CHARACTER, x: 0.9 })).finish(), ...extra]);
  if (direction === 'client') {
    const here = protobuf.Writer.create().uint32(10).string('firstTrain').uint32(26).bytes(character).finish();
    return Uint8Array.from(protobuf.Writer.create().uint32(8).uint32(1).uint32(34).bytes(here).finish());
  }
  const peer = protobuf.Writer.create().uint32(8).uint32(7).uint32(18).bytes(character).finish();
  const players = protobuf.Writer.create().uint32(18).bytes(peer).finish();
  return Uint8Array.from(protobuf.Writer.create().uint32(8).uint32(1).uint32(26).bytes(players).finish());
}

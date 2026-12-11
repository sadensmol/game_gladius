import { fileURLToPath } from 'node:url';
import protobuf from 'protobufjs';

export const REPO = fileURLToPath(new URL('../../../../', import.meta.url));
const schema = protobuf.loadSync(fileURLToPath(new URL('../../../../proto/gladius/meet/v1/meet.proto', import.meta.url)));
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

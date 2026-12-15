import { CLIENT, SERVER } from '../shared-time/codec';

export type Roster = {
  requestId: number;
  players?: { id: number; name?: string }[];
  nextAfterId?: number;
};

export type Frame = {
  profile?: { name: string };
  rosterRequest?: { requestId: number; afterId?: number };
  roster?: Roster;
};

export function decode(bytes: Uint8Array, client = false): Frame {
  const type = client ? CLIENT : SERVER;
  return type.toObject(type.decode(bytes), { longs: Number }) as Frame;
}

export function latestRoster(bytes: readonly Uint8Array[], requestId: number): Roster | undefined {
  return bytes.map((value) => decode(value).roster).filter((page) => page?.requestId === requestId).at(-1);
}

export function sentFrames(values: readonly unknown[]): Frame[] {
  return values.filter((value): value is Uint8Array => value instanceof Uint8Array).map((bytes) => decode(bytes, true));
}

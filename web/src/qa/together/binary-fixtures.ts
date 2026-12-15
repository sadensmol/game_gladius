import { fileURLToPath } from 'node:url';
import protobuf from 'protobufjs';

const schema = protobuf.loadSync(fileURLToPath(new URL('../../../../proto/gladius/meet/v1/meet.proto', import.meta.url)));
const client = schema.lookupType('gladius.meet.v1.ClientFrame');
const server = schema.lookupType('gladius.meet.v1.ServerFrame');

function record(value: unknown): Record<string, unknown> | undefined {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

export function encodeServerFixture(input: unknown): Uint8Array {
  let value: unknown = input;
  if (typeof input === 'string') {
    try { value = JSON.parse(input); } catch { return new Uint8Array([0]); }
  }
  const m = record(value);
  if (m === undefined) return new Uint8Array([0]);
  let wrong = false;
  const entry = m.entry;
  if (entry !== undefined && (typeof entry !== 'number' || !Number.isInteger(entry))) wrong = true;
  const character = (input: unknown): Record<string, unknown> => {
    const c = record(input) ?? {};
    for (const key of ['age', 'pushUpMs', 'id']) {
      if (c[key] !== undefined && (typeof c[key] !== 'number' || !Number.isInteger(c[key]))) wrong = true;
    }
    if (c.busy !== undefined && typeof c.busy !== 'boolean') wrong = true;
    if (c.x !== undefined && c.x !== null && typeof c.x !== 'number') wrong = true;
    if (c.age !== undefined && c.age !== null && typeof c.age !== 'number') wrong = true;
    return { ...(c.x === undefined || c.x === null ? {} : { x: c.x }),
      pose: ['stand', 'jump', 'pushUp'].indexOf(String(c.pose)) + 1,
      gender: ['girl', 'boy'].indexOf(String(c.gender)) + 1,
      age: c.age ?? 0, kimono: c.kimono ?? '', ...(c.pushUpMs === undefined ? {} : { pushUpMs: c.pushUpMs }),
      ...(c.busy === undefined ? {} : { busy: c.busy }) };
  };
  let payload: Record<string, unknown> = {};
  if (m.type === 'players' && Array.isArray(m.players)) {
    payload = { players: { ...(entry === undefined ? {} : { entry }), players: m.players.map((p: unknown) => {
      const c = record(p) ?? {};
      return { id: c.id ?? 0, character: character(c) };
    }) } };
  } else if (m.type === 'five') {
    if (typeof m.from !== 'number' || !Number.isInteger(m.from)) wrong = true;
    payload = { five: { ...(entry === undefined ? {} : { entry }), from: m.from ?? 0 } };
  }
  // Fractional integers and JSON-only scalar types migrate to malformed protobuf, not coerced defaults.
  return wrong ? new Uint8Array([0]) : server.encode(server.create({ version: 1, ...payload })).finish();
}

export function sessionFixture(): Uint8Array {
  return server.encode(server.create({ version: 1, session: { epoch: '0123456789abcdef0123456789abcdef', sequence: 1, mode: 1, gameTimeMs: 480000 } })).finish();
}

export function decodeClientFixture(bytes: Uint8Array): Record<string, unknown> | undefined {
  const frame = client.toObject(client.decode(bytes), { longs: Number });
  if (frame.here !== undefined) {
    const { place, entry, character: c } = frame.here;
    return { type: 'here', place, ...(entry === undefined || entry === 0 ? {} : { entry }),
      x: c.x, pose: ['stand', 'jump', 'pushUp'][c.pose - 1], gender: ['girl', 'boy'][c.gender - 1], age: c.age, kimono: c.kimono,
      ...(c.pushUpMs ? { pushUpMs: c.pushUpMs } : {}), ...(c.busy ? { busy: true } : {}) };
  }
  if (frame.away !== undefined) return { type: 'away' };
  if (frame.five !== undefined) return { type: 'five', to: frame.five.to };
  return undefined;
}

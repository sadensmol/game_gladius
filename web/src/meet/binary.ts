import { create, fromBinary, toBinary } from '@bufbuild/protobuf';

import { BELTS, KIMONO_COLORS } from '../character';
import { ClientFrameSchema, ServerFrameSchema, type Character, type ClientFrame } from './gen/gladius/meet/v1/meet_pb';
import { validWire } from './validate-wire';
import type { MeetingPose, OtherPlayer, PlayerMessage, ServerMessage, SharedAppearance } from './wire';
import { rosterName } from './name';
import type { RosterPlayer } from './meeting';

const POSES: readonly MeetingPose[] = ['stand', 'jump', 'pushUp', 'sit'] as const;
const SEATS = ['seat1', 'seat2', 'seat3', 'seat4'] as const;
const GENDERS = ['girl', 'boy'] as const;
const BELT_VALUES = ['none', 'white', 'grey-white'] as const;
const KIMONOS = ['none', ...KIMONO_COLORS.map(({ key }) => key)];

function safe(value: bigint, positive = false): boolean {
  return value >= (positive ? 1n : 0n) && value <= BigInt(Number.MAX_SAFE_INTEGER);
}

function toAppearance(value: Character | undefined): SharedAppearance | undefined {
  if (value === undefined || value.x === undefined || !Number.isFinite(value.x) || value.x < 0 || value.x > 1 ||
    value.age < 3 || value.age > 50 || value.pushUpMs > 600 || (value.pose !== 3 && value.pushUpMs !== 0) ||
    (value.pose === 4 ? value.seat === undefined || value.seat < 1 || value.seat > 4 : value.seat !== undefined)) return undefined;
  const pose = POSES[value.pose - 1];
  const gender = GENDERS[value.gender - 1];
  const kimono = KIMONO_COLORS.find(({ key }) => key === value.kimono)?.key ?? (value.kimono === 'none' ? 'none' : undefined);
  if (pose === undefined || gender === undefined || kimono === undefined) return undefined;
  const belt = value.belt === undefined ? undefined : BELT_VALUES[value.belt - 1];
  return { x: value.x, pose, gender, age: value.age, kimono,
    ...(value.pushUpMs === 0 ? {} : { pushUpMs: value.pushUpMs }),
    ...(value.seat === undefined ? {} : { seat: SEATS[value.seat - 1] }),
    ...(belt === undefined ? {} : { belt }) };
}

export function encodePlayerMessage(message: PlayerMessage): Uint8Array {
  let payload: ClientFrame['payload'];
  switch (message.type) {
    case 'profile': {
      const name = rosterName(message.name);
      if (name === undefined) return new Uint8Array();
      payload = { case: 'profile', value: { $typeName: 'gladius.meet.v1.Profile', name } };
      break;
    }
    case 'roster-request':
      if (!Number.isSafeInteger(message.requestId) || message.requestId <= 0 || !Number.isSafeInteger(message.afterId ?? 0) || (message.afterId ?? 0) < 0) return new Uint8Array();
      payload = { case: 'rosterRequest', value: { $typeName: 'gladius.meet.v1.RosterRequest', requestId: BigInt(message.requestId), afterId: BigInt(message.afterId ?? 0) } };
      break;
    case 'join':
      if (!Number.isFinite(message.soloTimeMs) || message.soloTimeMs < 480_000 || message.soloTimeMs > Number.MAX_SAFE_INTEGER) return new Uint8Array();
      payload = { case: 'join', value: { $typeName: 'gladius.meet.v1.Join', soloTimeMs: message.soloTimeMs } };
      break;
    case 'solo-clock':
      if (!Number.isFinite(message.gameTimeMs) || message.gameTimeMs < 480_000 || message.gameTimeMs > Number.MAX_SAFE_INTEGER) return new Uint8Array();
      payload = { case: 'soloClock', value: { $typeName: 'gladius.meet.v1.SoloClock', gameTimeMs: message.gameTimeMs } };
      break;
    case 'away':
      payload = { case: 'away', value: { $typeName: 'gladius.meet.v1.Away' } };
      break;
    case 'five':
      if (!Number.isSafeInteger(message.to) || message.to < 1) return new Uint8Array();
      payload = { case: 'five', value: { $typeName: 'gladius.meet.v1.GiveFive', to: BigInt(message.to) } };
      break;
    case 'here': {
      if (!/^[A-Za-z0-9-]{1,32}$/.test(message.place) || !Number.isSafeInteger(message.entry ?? 0) || (message.entry ?? 0) < 0 ||
        !Number.isFinite(message.x) || message.x < 0 || message.x > 1 || !Number.isInteger(message.age) || message.age < 3 || message.age > 50 ||
        !POSES.includes(message.pose) || !GENDERS.includes(message.gender) || !KIMONOS.includes(message.kimono) ||
        !Number.isInteger(message.pushUpMs ?? 0) || (message.pushUpMs ?? 0) < 0 || (message.pushUpMs ?? 0) > 600 ||
        (message.pose !== 'pushUp' && (message.pushUpMs ?? 0) !== 0) || (message.busy !== undefined && typeof message.busy !== 'boolean') ||
        (message.pose === 'sit' ? message.seat === undefined || !SEATS.includes(message.seat) : message.seat !== undefined) ||
        (message.belt !== undefined && !BELTS.includes(message.belt))) return new Uint8Array();
      payload = { case: 'here', value: { $typeName: 'gladius.meet.v1.Here', place: message.place, entry: BigInt(message.entry ?? 0),
        character: { $typeName: 'gladius.meet.v1.Character', x: message.x, pose: POSES.indexOf(message.pose) + 1,
          gender: GENDERS.indexOf(message.gender) + 1, age: message.age, kimono: message.kimono,
          pushUpMs: message.pushUpMs ?? 0, busy: message.busy === true,
          ...(message.seat === undefined ? {} : { seat: SEATS.indexOf(message.seat) + 1 }),
          ...(message.belt === undefined ? {} : { belt: BELT_VALUES.indexOf(message.belt) + 1 }) } } };
      break;
    }
  }
  const bytes = toBinary(ClientFrameSchema, create(ClientFrameSchema, { version: 1, payload }));
  return bytes.length <= 512 ? bytes : new Uint8Array();
}

export function decodeServerMessage(bytes: Uint8Array): ServerMessage | undefined {
  if (bytes.length > 4096 || !validWire(bytes, 'ServerFrame')) return undefined;
  try {
    const frame = fromBinary(ServerFrameSchema, bytes);
    if (frame.version !== 1) return undefined;
    switch (frame.payload.case) {
      case 'session': {
        const value = frame.payload.value;
        if (!/^[0-9a-f]{32}$/.test(value.epoch) || !safe(value.sequence, true) || (value.mode !== 1 && value.mode !== 2) ||
          value.gameTimeMs === undefined || !Number.isFinite(value.gameTimeMs) || value.gameTimeMs < 480_000 || value.gameTimeMs > Number.MAX_SAFE_INTEGER) return undefined;
        return { type: 'session', epoch: value.epoch, sequence: Number(value.sequence), mode: value.mode === 1 ? 'solo' : 'shared', gameTimeMs: value.gameTimeMs };
      }
      case 'players': {
        const value = frame.payload.value;
        if (!safe(value.entry)) return undefined;
        const players: OtherPlayer[] = [];
        const seen = new Set<number>();
        for (const player of value.players) {
          const appearance = toAppearance(player.character);
          if (appearance === undefined || !safe(player.id, true) || seen.has(Number(player.id))) continue;
          seen.add(Number(player.id));
          if (players.length < 7) players.push({ id: Number(player.id), ...appearance, ...(player.character?.busy === true ? { busy: true } : {}) });
        }
        return { type: 'players', ...(value.entry === 0n ? {} : { entry: Number(value.entry) }), players };
      }
      case 'five': {
        const value = frame.payload.value;
        if (!safe(value.entry) || !safe(value.from, true)) return undefined;
        return { type: 'five', ...(value.entry === 0n ? {} : { entry: Number(value.entry) }), from: Number(value.from) };
      }
      case 'roster': {
        const value = frame.payload.value;
        if (!safe(value.requestId, true) || !safe(value.nextAfterId) || value.players.length > 20) return undefined;
        const players: RosterPlayer[] = [];
        let previous = 0n;
        for (const player of value.players) {
          if (!safe(player.id, true) || player.id <= previous ||
            (player.name !== undefined && rosterName(player.name) !== player.name)) return undefined;
          previous = player.id;
          players.push({ id: Number(player.id), ...(player.name === undefined ? {} : { name: player.name }) });
        }
        if (value.nextAfterId !== 0n && (players.length === 0 || value.nextAfterId !== previous)) return undefined;
        return { type: 'roster', requestId: Number(value.requestId), players,
          ...(value.nextAfterId === 0n ? {} : { nextAfter: Number(value.nextAfterId) }) };
      }
      case undefined: return undefined;
    }
  } catch { return undefined; }
}

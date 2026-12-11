import { AGE_MAX, AGE_MIN, type Belt, type Gender, GENDERS, type Kimono, KIMONO_COLORS } from '../character';
import { PUSH_UP_MS } from '../push-ups';

export type MeetingPose = 'stand' | 'jump' | 'pushUp';

// all that another screen needs to draw a character
export type SharedCharacter = {
  // the share of the way between the walls of the window, 0 at the left one and 1 at the right one
  readonly x: number;
  readonly pose: MeetingPose;
  readonly pushUpMs?: number;
  readonly gender: Gender;
  readonly age: number;
  readonly kimono: Kimono;
};

export type SharedAppearance = SharedCharacter & {
  readonly belt?: Belt;
};

export type OtherPlayer = SharedAppearance & {
  // of the connection, not of the person
  readonly id: number;
  readonly busy?: boolean;
};

export type SessionState = {
  readonly epoch: string;
  readonly sequence: number;
  readonly mode: 'solo' | 'shared';
  readonly gameTimeMs: number;
};

type LegacyServerMessage =
  | { readonly type: 'players'; readonly entry?: number; readonly players: readonly OtherPlayer[] }
  // a high five of another player
  | { readonly type: 'five'; readonly entry?: number; readonly from: number };

export type ServerMessage = LegacyServerMessage | ({ readonly type: 'session' } & SessionState);

type LegacyPlayerMessage =
  | ({ readonly type: 'here'; readonly place: string; readonly entry?: number; readonly busy?: boolean } & SharedAppearance)
  | { readonly type: 'away' }
  | { readonly type: 'five'; readonly to: number };

export type PlayerMessage =
  | LegacyPlayerMessage
  | { readonly type: 'join'; readonly soloTimeMs: number }
  | { readonly type: 'solo-clock'; readonly gameTimeMs: number };

export function encodePlayerMessage(_message: PlayerMessage): Uint8Array {
  return new Uint8Array();
}

export function decodeServerMessage(_bytes: Uint8Array): ServerMessage | undefined {
  return undefined;
}

const MAX_OTHERS = 7;
const POSES: readonly MeetingPose[] = ['stand', 'jump', 'pushUp'];
const KIMONOS: readonly Kimono[] = ['none', ...KIMONO_COLORS.map(({ key }) => key)];

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null;
}

function isNumber(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && value >= min && value <= max;
}

function isId(value: unknown): value is number {
  return Number.isSafeInteger(value);
}

function readPlayer(value: unknown): OtherPlayer | undefined {
  if (!isRecord(value)) {
    return undefined;
  }
  const { id, x, age, pushUpMs, busy } = value;
  const pose = POSES.find((name) => name === value.pose);
  const gender = GENDERS.find((name) => name === value.gender);
  const kimono = KIMONOS.find((name) => name === value.kimono);
  if (pose === undefined || gender === undefined || kimono === undefined) {
    return undefined;
  }
  if (!isId(id) || !isNumber(x, 0, 1) || !isNumber(age, AGE_MIN, AGE_MAX) || !Number.isInteger(age)) {
    return undefined;
  }
  if (pushUpMs !== undefined && (!isNumber(pushUpMs, 0, PUSH_UP_MS) || !Number.isInteger(pushUpMs) || (pushUpMs !== 0 && pose !== 'pushUp'))) {
    return undefined;
  }
  if (busy !== undefined && typeof busy !== 'boolean') {
    return undefined;
  }
  return { id, x, pose, gender, age, kimono, ...(pushUpMs === undefined ? {} : { pushUpMs }), ...(busy === undefined ? {} : { busy }) };
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

// undefined for a message that is not right
export function readMessage(text: string): LegacyServerMessage | undefined {
  const message = parse(text);
  if (!isRecord(message)) {
    return undefined;
  }
  const { type, players, from, entry } = message;
  if (entry !== undefined && (!isId(entry) || entry < 0)) {
    return undefined;
  }
  if (type === 'players' && Array.isArray(players)) {
    const right = players.map(readPlayer).filter((player) => player !== undefined);
    return { type, ...(entry === undefined ? {} : { entry }), players: right.slice(0, MAX_OTHERS) };
  }
  return type === 'five' && isId(from) ? { type, ...(entry === undefined ? {} : { entry }), from } : undefined;
}

// only the fields that the server may know, whatever else the message holds
function allowedFields(message: LegacyPlayerMessage): LegacyPlayerMessage {
  switch (message.type) {
    case 'here': {
      const { type, place, entry, x, pose, pushUpMs, gender, age, kimono, busy } = message;
      return {
        type, place, ...(entry === undefined ? {} : { entry }), x, pose, gender, age, kimono,
        ...(pushUpMs === undefined || pushUpMs === 0 ? {} : { pushUpMs }),
        ...(busy === true ? { busy } : {}),
      };
    }
    case 'away':
      return { type: message.type };
    case 'five':
      return { type: message.type, to: message.to };
  }
}

export function writeMessage(message: PlayerMessage): string {
  if (message.type === 'join' || message.type === 'solo-clock') {
    return '';
  }
  return JSON.stringify(allowedFields(message));
}

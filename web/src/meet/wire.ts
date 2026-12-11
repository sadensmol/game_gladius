import { AGE_MAX, AGE_MIN, type Gender, GENDERS, type Kimono, KIMONO_COLORS } from '../character';

export type MeetingPose = 'stand' | 'jump' | 'pushUp';

// all that another screen needs to draw a character
export type SharedCharacter = {
  // the share of the way between the walls of the window, 0 at the left one and 1 at the right one
  readonly x: number;
  readonly pose: MeetingPose;
  readonly gender: Gender;
  readonly age: number;
  readonly kimono: Kimono;
};

export type OtherPlayer = SharedCharacter & {
  // of the connection, not of the person
  readonly id: number;
};

export type ServerMessage =
  | { readonly type: 'players'; readonly players: readonly OtherPlayer[] }
  // a high five of another player
  | { readonly type: 'five'; readonly from: number };

export type PlayerMessage =
  | ({ readonly type: 'here'; readonly place: string } & SharedCharacter)
  | { readonly type: 'away' }
  | { readonly type: 'five'; readonly to: number };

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
  const { id, x, age } = value;
  const pose = POSES.find((name) => name === value.pose);
  const gender = GENDERS.find((name) => name === value.gender);
  const kimono = KIMONOS.find((name) => name === value.kimono);
  if (pose === undefined || gender === undefined || kimono === undefined) {
    return undefined;
  }
  if (!isId(id) || !isNumber(x, 0, 1) || !isNumber(age, AGE_MIN, AGE_MAX) || !Number.isInteger(age)) {
    return undefined;
  }
  return { id, x, pose, gender, age, kimono };
}

function parse(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

// undefined for a message that is not right
export function readMessage(text: string): ServerMessage | undefined {
  const message = parse(text);
  if (!isRecord(message)) {
    return undefined;
  }
  const { type, players, from } = message;
  if (type === 'players' && Array.isArray(players)) {
    const right = players.map(readPlayer).filter((player) => player !== undefined);
    return { type, players: right.slice(0, MAX_OTHERS) };
  }
  return type === 'five' && isId(from) ? { type, from } : undefined;
}

// only the fields that the server may know, whatever else the message holds
function allowedFields(message: PlayerMessage): PlayerMessage {
  switch (message.type) {
    case 'here': {
      const { type, place, x, pose, gender, age, kimono } = message;
      return { type, place, x, pose, gender, age, kimono };
    }
    case 'away':
      return { type: message.type };
    case 'five':
      return { type: message.type, to: message.to };
  }
}

export function writeMessage(message: PlayerMessage): string {
  return JSON.stringify(allowedFields(message));
}

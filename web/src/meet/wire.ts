import type { Gender, Kimono } from '../character';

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

// undefined for a message that is not right
export function readMessage(_text: string): ServerMessage | undefined {
  return undefined;
}

export function writeMessage(_message: PlayerMessage): string {
  return '';
}

import type { Belt, Gender, Kimono } from '../character';
import type { Outfit } from '../clothing';
import type { PublicCombat, PublicCombatHold, PublicMotion, TrainSeat } from './gameplay';
import type { RosterPage } from './meeting';

export type MeetingPose = 'stand' | 'jump' | 'pushUp' | 'sit';

// the side a character turns to; absent means right
export type Facing = 'left' | 'right';

export type SharedCharacter = {
  readonly x: number;
  readonly pose: MeetingPose;
  readonly seat?: TrainSeat;
  readonly pushUpMs?: number;
  readonly gender: Gender;
  readonly age: number;
  readonly kimono: Kimono;
};

export type SharedAppearance = SharedCharacter & {
  readonly belt?: Belt;
  readonly motion?: PublicMotion;
  readonly outfit?: Outfit;
};

export type OtherPlayer = SharedAppearance & {
  readonly id: number;
  readonly busy?: boolean;
  readonly combat?: PublicCombat;
  readonly combatHold?: PublicCombatHold;
  readonly facing?: Facing;
};

export type SessionState = {
  readonly epoch: string;
  readonly sequence: number;
  readonly mode: 'solo' | 'shared';
  readonly gameTimeMs: number;
};

export type ServerMessage =
  | { readonly type: 'players'; readonly entry?: number; readonly players: readonly OtherPlayer[] }
  | { readonly type: 'five'; readonly entry?: number; readonly from: number }
  | ({ readonly type: 'roster'; readonly requestId: number } & RosterPage)
  | ({ readonly type: 'session' } & SessionState);

export type PlayerMessage =
  | ({ readonly type: 'here'; readonly place: string; readonly entry?: number; readonly busy?: boolean } & SharedAppearance)
  | { readonly type: 'away' }
  | { readonly type: 'five'; readonly to: number }
  | { readonly type: 'join'; readonly soloTimeMs: number }
  | { readonly type: 'profile'; readonly name: string }
  | { readonly type: 'roster-request'; readonly requestId: number; readonly afterId?: number }
  | { readonly type: 'solo-clock'; readonly gameTimeMs: number };

export { encodePlayerMessage, decodeServerMessage } from './binary';

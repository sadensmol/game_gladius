import type { GameClock } from './game-clock';

// barred on a day without training
export type ClubDoorState = 'open' | 'closed' | 'barred';

// what a late player does
export const PUSH_UPS: number = 0;

export function clubDoorState(_clock: GameClock | undefined): ClubDoorState {
  return 'barred';
}

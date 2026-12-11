import type { GameClock } from './game-clock';

// barred on a day without training
export type ClubDoorState = 'open' | 'closed' | 'barred';

// what a late player does
export const PUSH_UPS: number = 100;

// open until the training starts, closed for the rest of that day
export function clubDoorState(clock: GameClock | undefined): ClubDoorState {
  const start = clock?.trainingTime();
  if (clock === undefined || start === undefined) {
    return 'barred';
  }
  const { hour, minute } = clock.time();
  const isInTime = hour < start.hour || (hour === start.hour && minute < start.minute);
  return isInTime ? 'open' : 'closed';
}

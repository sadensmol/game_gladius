import type { Character } from './character';
import { AT_REST, type PersonMotion } from './person-motion';

export type Classmate = Pick<Character, 'gender' | 'age' | 'kimono'>;

export type WarmUpStage = 'arriving' | 'running' | 'liningUp' | 'rolling' | 'rollingBack' | 'over';

// in units of the 800x600 room: the middles of the player's character and of a person at the door, when the warm-up starts
export type WarmUpStart = {
  readonly player: Pick<Character, 'gender' | 'age'>;
  readonly playerX: number;
  readonly doorX: number;
};

export type WarmUpPerson = {
  // the middle of the person and the line under its feet, in units of the 800x600 room
  readonly x: number;
  readonly floorLine: number;
  // 1 at the front of the mats, smaller farther away
  readonly sizeShare: number;
  readonly motion: PersonMotion;
  // whole turns of a roll, positive head first; undefined on the feet
  readonly roll: number | undefined;
};

export type WarmUp = {
  readonly stage: WarmUpStage;
  readonly player: WarmUpPerson;
  // in the order of CLASSMATES; undefined before the person comes in
  readonly classmates: readonly (WarmUpPerson | undefined)[];
};

export const CLASSMATES: readonly Classmate[] = [];

// the time is since the trainer's hello
export function warmUpAt(_elapsedMs: number, _start: WarmUpStart): WarmUp {
  return { stage: 'arriving', player: { x: 0, floorLine: 0, sizeShare: 0, motion: AT_REST, roll: undefined }, classmates: [] };
}

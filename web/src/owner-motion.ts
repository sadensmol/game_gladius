import type { OwnerSnapshot } from './meet/gameplay';
import type { PersonMotion } from './person-motion';

export type OwnerMotion = {
  readonly generation: number;
  readonly entry: number;
  readonly instance: string;
  readonly sequence: number;
  readonly continuityKey: string;
  readonly enabled: boolean;
  readonly fromX: number;
  readonly targetX: number;
  readonly elapsedMs: number;
  readonly motion: PersonMotion;
  readonly running: boolean;
};

export type OwnerMotionParams = {
  readonly snapshot: OwnerSnapshot;
  readonly deltaMs: number;
  readonly enabled: boolean;
};

export function advanceOwnerMotion(_previous: OwnerMotion | undefined, _params: OwnerMotionParams): OwnerMotion {
  return {
    generation: 0,
    entry: 0,
    instance: '',
    sequence: 0,
    continuityKey: '',
    enabled: false,
    fromX: 0,
    targetX: 0,
    elapsedMs: 0,
    motion: { offset: 0, walkedMs: 0, jumpedMs: undefined, direction: 0 },
    running: false,
  };
}

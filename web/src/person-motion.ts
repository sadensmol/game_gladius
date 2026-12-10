import type { Gender } from './character';

// lengths are in units of the 800x600 room
export type PersonMotion = {
  // how far right of the first place
  readonly offset: number;
  readonly walkedMs: number;
  // undefined on the floor
  readonly jumpedMs: number | undefined;
  // the way it walks; 0 stands or jumps on the spot
  readonly direction: WalkDirection;
};

export type WalkLimits = { readonly min: number; readonly max: number };

export type WalkDirection = -1 | 0 | 1;

export type PersonGait = {
  // per second
  readonly walkSpeed: number;
  readonly jumpHeight: number;
  readonly jumpMs: number;
  readonly stepMs: number;
  // degrees a leg swings to each side in a walk
  readonly stepSwing: number;
};

// degrees from hanging straight down, each part on its own: the forearm does not add to the upper arm.
// turned to a side, positive is the way the person walks; facing the player, positive is away from the body
export type LimbPose = { readonly upper: number; readonly lower: number };

// the sides are the person's own
export type LimbPair = { readonly left: LimbPose; readonly right: LimbPose };

export type PersonPose = {
  // 0 faces the player
  readonly turn: WalkDirection;
  // false for the still picture of a standing person
  readonly moving: boolean;
  readonly arms: LimbPair;
  readonly legs: LimbPair;
};

const WALK_SPEED = 240;
const STEP_MS = 250;
const STEP_HEIGHT = 8;
const JUMP_MS = 600;
const JUMP_HEIGHT = 100;

export const AT_REST: PersonMotion = { offset: 0, walkedMs: 0, jumpedMs: undefined, direction: 0 };

const HANGING: LimbPose = { upper: 0, lower: 0 };

export function personGait(_gender: Gender, _age: number): PersonGait {
  return { walkSpeed: 0, jumpHeight: 0, jumpMs: 0, stepMs: 0, stepSwing: 0 };
}

export function personPose(_motion: PersonMotion, _gait: PersonGait): PersonPose {
  return { turn: 0, moving: false, arms: { left: HANGING, right: HANGING }, legs: { left: HANGING, right: HANGING } };
}

export function startJump(motion: PersonMotion): PersonMotion {
  return motion.jumpedMs === undefined ? { ...motion, jumpedMs: 0 } : motion;
}

export function keepInside(motion: PersonMotion, { min, max }: WalkLimits): PersonMotion {
  return { ...motion, offset: Math.min(Math.max(motion.offset, min), max) };
}

export type MoveParams = { readonly direction: WalkDirection; readonly deltaMs: number; readonly gait: PersonGait };

export function moveOn(motion: PersonMotion, { direction, deltaMs }: MoveParams): PersonMotion {
  const jumpedMs = motion.jumpedMs === undefined ? undefined : motion.jumpedMs + deltaMs;
  return {
    ...motion,
    offset: motion.offset + (direction * WALK_SPEED * deltaMs) / 1000,
    walkedMs: direction === 0 ? 0 : motion.walkedMs + deltaMs,
    jumpedMs: jumpedMs === undefined || jumpedMs >= JUMP_MS ? undefined : jumpedMs,
  };
}

export function heightAboveFloor({ walkedMs, jumpedMs }: PersonMotion, _gait: PersonGait): number {
  if (jumpedMs === undefined) {
    return STEP_HEIGHT * Math.abs(Math.sin((Math.PI * walkedMs) / STEP_MS));
  }
  const share = jumpedMs / JUMP_MS;
  return 4 * JUMP_HEIGHT * share * (1 - share);
}

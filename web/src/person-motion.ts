import type { Gender } from './character';
import { characterAbilities } from './character-abilities';
import { characterLook } from './character-look';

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

// of a grown man
const WALK_SPEED = 240;
const JUMP_HEIGHT = 120;
// a jump of 100 takes 600 ms; every other one falls as fast
const JUMP_MS_PER_ROOT_HEIGHT = 60;
const STEP_HEIGHT = 8;
// from the hip to the sole of a grown-up
const LEG_LENGTH = 158;
const SMALLEST_SWING = 10;
const LARGEST_SWING = 28;
const ELBOW_BEND = 25;
const KNEE_BEND = 45;

export const AT_REST: PersonMotion = { offset: 0, walkedMs: 0, jumpedMs: undefined, direction: 0 };

const HANGING: LimbPose = { upper: 0, lower: 0 };

const STANDING: PersonPose = {
  turn: 0,
  moving: false,
  arms: { left: HANGING, right: HANGING },
  legs: { left: HANGING, right: HANGING },
};

type Limbs = Pick<PersonPose, 'arms' | 'legs'>;

// the top of a jump. the forearms go up in front of the chest, so the hands stay in the window at its edge
const FRONT_JUMP: Limbs = {
  arms: { left: { upper: 130, lower: -188 }, right: { upper: 130, lower: -188 } },
  legs: { left: { upper: 28, lower: -22 }, right: { upper: 28, lower: -22 } },
};
const SIDE_JUMP: Limbs = {
  arms: { left: { upper: 112, lower: 150 }, right: { upper: 135, lower: 165 } },
  legs: { left: { upper: 10, lower: -60 }, right: { upper: 45, lower: -25 } },
};

export function personGait(gender: Gender, age: number): PersonGait {
  const { vigor, speedShare, jumpShare } = characterAbilities(gender, age);
  const walkSpeed = WALK_SPEED * speedShare;
  const jumpHeight = JUMP_HEIGHT * jumpShare;
  const stepSwing = SMALLEST_SWING + (LARGEST_SWING - SMALLEST_SWING) * vigor;
  // as long as the legs reach, so the feet do not slide
  const stepLength = 2 * LEG_LENGTH * characterLook(gender, { age }).heightShare * Math.sin(radians(stepSwing));
  return {
    walkSpeed,
    jumpHeight,
    jumpMs: JUMP_MS_PER_ROOT_HEIGHT * Math.sqrt(jumpHeight),
    stepMs: (1000 * stepLength) / walkSpeed,
    stepSwing,
  };
}

export function radians(degrees: number): number {
  return (Math.PI * degrees) / 180;
}

function walkingLimbs(walkedMs: number, { stepMs, stepSwing }: PersonGait): Limbs {
  const phase = (Math.PI * walkedMs) / stepMs;
  const arm = (upper: number): LimbPose => ({ upper, lower: upper + ELBOW_BEND });
  const leg = (upper: number, forwardShare: number): LimbPose => ({
    upper,
    lower: upper - (KNEE_BEND * stepSwing * Math.max(0, forwardShare)) / LARGEST_SWING,
  });
  const swing = stepSwing * Math.cos(phase);
  return {
    arms: { left: arm(swing), right: arm(-swing) },
    legs: { left: leg(-swing, Math.sin(phase)), right: leg(swing, -Math.sin(phase)) },
  };
}

function mixLimbs(from: Limbs, to: Limbs, share: number): Limbs {
  const mix = (start: number, end: number): number => start + (end - start) * share;
  const mixPose = (start: LimbPose, end: LimbPose): LimbPose => ({ upper: mix(start.upper, end.upper), lower: mix(start.lower, end.lower) });
  const mixPair = (start: LimbPair, end: LimbPair): LimbPair => ({ left: mixPose(start.left, end.left), right: mixPose(start.right, end.right) });
  return { arms: mixPair(from.arms, to.arms), legs: mixPair(from.legs, to.legs) };
}

export function personPose({ walkedMs, jumpedMs, direction }: PersonMotion, gait: PersonGait): PersonPose {
  if (direction === 0 && jumpedMs === undefined) {
    return STANDING;
  }
  const onFloor: Limbs = direction === 0 ? STANDING : walkingLimbs(walkedMs, gait);
  const limbs =
    jumpedMs === undefined
      ? onFloor
      : mixLimbs(onFloor, direction === 0 ? FRONT_JUMP : SIDE_JUMP, Math.sin((Math.PI * jumpedMs) / gait.jumpMs));
  return { turn: direction, moving: true, ...limbs };
}

export function startJump(motion: PersonMotion): PersonMotion {
  return motion.jumpedMs === undefined ? { ...motion, jumpedMs: 0 } : motion;
}

export function keepInside(motion: PersonMotion, { min, max }: WalkLimits): PersonMotion {
  return { ...motion, offset: Math.min(Math.max(motion.offset, min), max) };
}

export type MoveParams = { readonly direction: WalkDirection; readonly deltaMs: number; readonly gait: PersonGait };

export function moveOn(motion: PersonMotion, { direction, deltaMs, gait }: MoveParams): PersonMotion {
  const jumpedMs = motion.jumpedMs === undefined ? undefined : motion.jumpedMs + deltaMs;
  return {
    offset: motion.offset + (direction * gait.walkSpeed * deltaMs) / 1000,
    walkedMs: direction === 0 ? 0 : motion.walkedMs + deltaMs,
    jumpedMs: jumpedMs === undefined || jumpedMs >= gait.jumpMs ? undefined : jumpedMs,
    direction,
  };
}

export function heightAboveFloor({ walkedMs, jumpedMs }: PersonMotion, { jumpHeight, jumpMs, stepMs, stepSwing }: PersonGait): number {
  if (jumpedMs === undefined) {
    return ((STEP_HEIGHT * stepSwing) / LARGEST_SWING) * Math.abs(Math.sin((Math.PI * walkedMs) / stepMs));
  }
  const share = jumpedMs / jumpMs;
  return 4 * jumpHeight * share * (1 - share);
}

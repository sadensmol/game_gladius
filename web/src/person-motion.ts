// lengths are in units of the 800x600 room
export type PersonMotion = {
  // how far right of the first place
  readonly offset: number;
  readonly walkedMs: number;
  // undefined on the floor
  readonly jumpedMs: number | undefined;
};

export type WalkLimits = { readonly min: number; readonly max: number };

export type WalkDirection = -1 | 0 | 1;

const WALK_SPEED = 240;
const STEP_MS = 250;
const STEP_HEIGHT = 8;
const JUMP_MS = 600;
const JUMP_HEIGHT = 100;

export const AT_REST: PersonMotion = { offset: 0, walkedMs: 0, jumpedMs: undefined };

export function startJump(motion: PersonMotion): PersonMotion {
  return motion.jumpedMs === undefined ? { ...motion, jumpedMs: 0 } : motion;
}

export function keepInside(motion: PersonMotion, { min, max }: WalkLimits): PersonMotion {
  return { ...motion, offset: Math.min(Math.max(motion.offset, min), max) };
}

export function moveOn(motion: PersonMotion, direction: WalkDirection, deltaMs: number): PersonMotion {
  const jumpedMs = motion.jumpedMs === undefined ? undefined : motion.jumpedMs + deltaMs;
  return {
    offset: motion.offset + (direction * WALK_SPEED * deltaMs) / 1000,
    walkedMs: direction === 0 ? 0 : motion.walkedMs + deltaMs,
    jumpedMs: jumpedMs === undefined || jumpedMs >= JUMP_MS ? undefined : jumpedMs,
  };
}

export function heightAboveFloor({ walkedMs, jumpedMs }: PersonMotion): number {
  if (jumpedMs === undefined) {
    return STEP_HEIGHT * Math.abs(Math.sin((Math.PI * walkedMs) / STEP_MS));
  }
  const share = jumpedMs / JUMP_MS;
  return 4 * JUMP_HEIGHT * share * (1 - share);
}

import type { Direction, OwnerSnapshot } from './meet/gameplay';
import type { PersonMotion } from './person-motion';

export const OWNER_ROUND_TRIP_MS = 100;
export const OWNER_CORRECTION_MS = 300;
export const OWNER_SNAP_UNITS = 400;
export const OWNER_UNCONFIRMED_MS = 100;

export type OwnerInput = Readonly<{ direction: Direction; running: boolean }>;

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
  readonly input?: OwnerInput;
  readonly roundTripMs?: number;
};

export function advanceOwnerMotion(previous: OwnerMotion | undefined, { snapshot, deltaMs, enabled }: OwnerMotionParams): OwnerMotion {
  const { actor, core, profile, place } = snapshot;
  enabled = enabled && !snapshot.paused;
  const continuityKey = JSON.stringify([profile, place.room, place.width, actor.kimonoOn, actor.outfit, actor.seat,
    core.rest.kind, core.transition?.kind, core.transition?.target, core.club.phase,
    snapshot.domains.map((domain) => domain.domain === 'school' ? [domain.domain, domain.value.phase, domain.value.serving]
      : [domain.domain, domain.value.phase])]);
  const anchored = actor.pose === 'sit' || actor.pose === 'pushUp' || core.rest.kind !== 'none'
    || core.transition !== undefined || core.club.phase === 'warmup' || core.club.phase === 'gathering' || core.club.phase === 'practice';
  const reset = previous === undefined || previous.generation !== snapshot.generation || previous.entry !== snapshot.entry
    || previous.instance !== place.instance || previous.continuityKey !== continuityKey
    || !enabled || !previous.enabled || anchored;
  const fromX = reset ? actor.worldX
    : actor.worldX !== previous.targetX ? previous.motion.offset : previous.fromX;
  const elapsedMs = reset ? 100 : Math.min(100,
    (actor.worldX !== previous.targetX ? 0 : previous.elapsedMs) + (Number.isFinite(deltaMs) ? Math.max(0, deltaMs) : 0));
  return {
    generation: snapshot.generation,
    entry: snapshot.entry,
    instance: place.instance,
    sequence: snapshot.sequence,
    continuityKey,
    enabled,
    fromX,
    targetX: actor.worldX,
    elapsedMs,
    motion: {
      offset: fromX + (actor.worldX - fromX) * elapsedMs / 100,
      walkedMs: !enabled || actor.direction === 0 ? 0
        : (reset ? 0 : previous.motion.walkedMs) + (Number.isFinite(deltaMs) ? Math.min(100, Math.max(0, deltaMs)) : 0),
      jumpedMs: actor.pose === 'jump' ? actor.jumpMs : undefined,
      direction: enabled ? actor.direction : 0,
    },
    running: enabled && actor.running === true,
  };
}

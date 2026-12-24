import type { Direction, OwnerSnapshot } from './meet/gameplay';
import { personGait, type PersonMotion, RUN_SPEED_MULTIPLIER } from './person-motion';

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
  readonly prediction?: OwnerPrediction;
};

type DisplayPoint = Readonly<{ atMs: number; x: number }>;

// the recent display on its own clock, shifted by every correction, to compare confirmations one round trip late
type OwnerPrediction = Readonly<{
  clockMs: number;
  history: readonly DisplayPoint[];
  correctionX: number;
  correctionSpeed: number;
  inputDirection: Direction;
  unconfirmedMs: number;
}>;

export type OwnerMotionParams = {
  readonly snapshot: OwnerSnapshot;
  readonly deltaMs: number;
  readonly enabled: boolean;
  readonly input?: OwnerInput;
  readonly roundTripMs?: number;
};

const HISTORY_MS = 2000;
// a correction this much bigger or smaller than the one under way is new information that sets a new correction speed
const NEW_CORRECTION_UNITS = 0.5;
// a new correction finishes within this time, as the blend of confirmed positions did, well inside OWNER_CORRECTION_MS
const GLIDE_MS = 100;
// per ms; also small corrections end soon
const LEAST_CORRECTION_SPEED = 0.05;

function continuityKeyOf({ actor, core, profile, place, domains }: OwnerSnapshot): string {
  return JSON.stringify([profile, place.room, place.width, actor.kimonoOn, actor.outfit, actor.seat,
    core.rest.kind, core.transition?.kind, core.transition?.target, core.club.phase,
    domains.map((domain) => domain.domain === 'school' ? [domain.domain, domain.value.phase, domain.value.serving]
      : [domain.domain, domain.value.phase])]);
}

function isAnchored({ actor, core }: OwnerSnapshot): boolean {
  return actor.pose === 'sit' || actor.pose === 'pushUp' || core.rest.kind !== 'none'
    || core.transition !== undefined || core.club.phase === 'warmup' || core.club.phase === 'gathering' || core.club.phase === 'practice';
}

// the refusals of a move (internal/gameplay/transaction.go busy) that the browser can see; the unconfirmed timeout covers the rest
function holdsStill({ inventory, core, place }: OwnerSnapshot): boolean {
  return inventory.using !== undefined || core.combat?.active !== undefined || core.restaurant.step === 'choosing'
    || (place.room === 'club' && core.club.phase !== 'idle' && core.club.phase !== 'ready');
}

function displayAt(history: readonly DisplayPoint[], atMs: number, fallback: number): number {
  const after = history.findIndex((point) => point.atMs >= atMs);
  if (after === -1) return history.at(-1)?.x ?? fallback;
  const to = history[after];
  const from = history[after - 1];
  if (to === undefined) return fallback;
  if (from === undefined || to.atMs === from.atMs) return to.x;
  return from.x + (to.x - from.x) * (atMs - from.atMs) / (to.atMs - from.atMs);
}

function withinPlace(x: number, { minX, maxX }: OwnerSnapshot['place']): number {
  return Math.min(maxX, Math.max(minX, x));
}

export function advanceOwnerMotion(previous: OwnerMotion | undefined, params: OwnerMotionParams): OwnerMotion {
  return params.input === undefined ? blendOwnerMotion(previous, params) : predictOwnerMotion(previous, { ...params, input: params.input });
}

function blendOwnerMotion(previous: OwnerMotion | undefined, { snapshot, deltaMs, enabled }: OwnerMotionParams): OwnerMotion {
  const { actor, place } = snapshot;
  enabled = enabled && !snapshot.paused;
  const continuityKey = continuityKeyOf(snapshot);
  const anchored = isAnchored(snapshot);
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

type PredictParams = OwnerMotionParams & Readonly<{ input: OwnerInput }>;

function predictOwnerMotion(previous: OwnerMotion | undefined, { snapshot, deltaMs, enabled, input, roundTripMs }: PredictParams): OwnerMotion {
  const { actor, place, profile } = snapshot;
  enabled = enabled && !snapshot.paused;
  const continuityKey = continuityKeyOf(snapshot);
  const prediction = previous?.prediction;
  const identity = { generation: snapshot.generation, entry: snapshot.entry, instance: place.instance, sequence: snapshot.sequence, continuityKey, enabled };
  const at = (x: number, next: OwnerPrediction, direction: Direction, walkedMs: number, running: boolean): OwnerMotion => ({
    ...identity, fromX: x, targetX: actor.worldX, elapsedMs: 0, running, prediction: next,
    motion: { offset: x, walkedMs, jumpedMs: actor.pose === 'jump' ? actor.jumpMs : undefined, direction },
  });
  const settled = (clockMs: number): OwnerMotion => at(actor.worldX, { clockMs, history: [{ atMs: clockMs, x: actor.worldX }],
    correctionX: 0, correctionSpeed: 0, inputDirection: input.direction, unconfirmedMs: 0 }, 0, 0, false);
  if (previous === undefined || prediction === undefined || previous.generation !== snapshot.generation || previous.entry !== snapshot.entry
    || previous.instance !== place.instance || previous.continuityKey !== continuityKey || !enabled || isAnchored(snapshot)) {
    return settled(prediction?.clockMs ?? 0);
  }
  const stepMs = Number.isFinite(deltaMs) ? Math.max(0, deltaMs) : 0;
  const clockMs = prediction.clockMs + stepMs;
  const roundTrip = roundTripMs !== undefined && Number.isFinite(roundTripMs) ? Math.max(0, roundTripMs) : OWNER_ROUND_TRIP_MS;
  const unconfirmed = input.direction !== 0 && actor.direction !== input.direction;
  const unconfirmedMs = !unconfirmed ? 0 : (input.direction === prediction.inputDirection ? prediction.unconfirmedMs : 0) + stepMs;
  const predicting = input.direction !== 0 && !holdsStill(snapshot) && unconfirmedMs <= roundTrip + OWNER_UNCONFIRMED_MS;
  const running = predicting && input.running;
  const speed = personGait(profile.gender, profile.age).walkSpeed / 1000 * (running ? RUN_SPEED_MULTIPLIER : 1);
  const predicted = withinPlace(previous.motion.offset + (predicting ? input.direction * speed * stepMs : 0), place);
  let { history, correctionX, correctionSpeed } = prediction;
  if (snapshot.sequence !== previous.sequence || actor.worldX !== previous.targetX) {
    const difference = actor.worldX - displayAt(history, clockMs - roundTrip, previous.motion.offset);
    if (Math.abs(difference) > OWNER_SNAP_UNITS) return settled(clockMs);
    if (Math.abs(difference - correctionX) > NEW_CORRECTION_UNITS) {
      correctionSpeed = Math.max(LEAST_CORRECTION_SPEED, Math.abs(difference) / GLIDE_MS);
    }
    correctionX = difference;
  }
  const correction = Math.sign(correctionX) * Math.min(Math.abs(correctionX), correctionSpeed * stepMs);
  const offset = withinPlace(predicted + correction, place);
  const shift = offset - predicted;
  correctionX -= correction;
  history = [...history.filter((point) => point.atMs >= clockMs - HISTORY_MS).map((point) => ({ atMs: point.atMs, x: point.x + shift })), { atMs: clockMs, x: offset }];
  const direction = predicting ? input.direction : 0;
  const walkedMs = predicting ? previous.motion.walkedMs + Math.min(100, stepMs) : 0;
  return at(offset, { clockMs, history, correctionX, correctionSpeed, inputDirection: input.direction, unconfirmedMs }, direction, walkedMs, running);
}

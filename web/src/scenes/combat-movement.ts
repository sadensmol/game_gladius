import type * as Phaser from 'phaser';
import type { CombatMove, CombatResult, CombatRole, PublicCombat } from '../meet/gameplay';
import { PERSON_FRAME } from '../person-motion';
import { type Angles, BJJ_FRAMES, type BjjActorPlace, type BjjPlacement, blendFrames, type Frame, STAND, toPose } from './bjj-movement';
import { type Point, SOLE_Y, turnedExtent } from './person-limbs';

export type Facing = -1 | 1;

// in world units, as far as an attack reaches
const REACH = 75;
const WINDUP_MS = 900;
const ACTION_MS = 1350;
const END_MS = 1950;
// the stance lifts the soles to the standing line at the start and the end, as the ordinary picture stands
const STANDING_LIFT_MS = 150;

// the angles of the arms and legs against the floor; the frame of the person turns by the lean
function lean(angle: number, shift: number, arms: Angles, legs: Angles): Frame {
  return {
    angle, shift,
    arms: [arms[0] + angle, arms[1] + angle, arms[2] + angle, arms[3] + angle],
    legs: [legs[0] + angle, legs[1] + angle, legs[2] + angle, legs[3] + angle],
  };
}

// the near arm and leg come first; 0 points down and a positive angle points toward the partner
const STANCE = lean(8, 0, [35, 135, 30, 140], [20, -5, -20, -10]);
const GUARD = lean(4, 0, [30, 150, 25, 155], [15, -5, -18, -8]);
const LEVEL_CHANGE = lean(25, 10, [45, 80, 40, 85], [55, -15, -30, -40]);
const DOUBLE_LEG_SHOT = lean(40, 45, [30, 70, 25, 75], [10, -110, -55, -80]);
const DOUBLE_LEG_DRIVE = lean(45, 55, [25, 65, 20, 70], [15, -108, -62, -82]);
const SINGLE_LEG_CLASP = lean(30, 35, [40, 40, 40, 40], [10, -115, -38, -88]);
const SINGLE_LEG_LIFT = lean(12, 30, [50, 110, 50, 110], [20, -5, -20, -15]);
const BODY_LOCK_STEP = lean(15, 15, [60, 120, 55, 125], [35, 0, -25, -15]);
const BODY_LOCK = lean(12, 30, [55, 95, 55, 95], [50, 5, -15, -15]);
const BODY_LOCK_TRIP = lean(18, 35, [55, 95, 55, 95], [70, 30, -20, -20]);
const SPRAWL_ENTRY = lean(30, -10, [20, 60, 15, 60], [10, -10, -35, -30]);
const SPRAWL = lean(72, -15, [10, 30, 15, 40], [-68, -66, -76, -74]);
const FRAME_UP = lean(0, 0, [50, 150, 45, 155], [20, 0, -20, -10]);
const FRAME_PUSH = lean(-4, -10, [80, 90, 76, 88], [20, 5, -15, -5]);
const HIP_ESCAPE_SIT = lean(-10, -10, [-20, -10, 40, 120], [60, 0, 40, -10]);
const HIP_ESCAPE_POST = lean(-35, -30, [-10, -5, 100, 120], [130, 0, 115, 20]);
const HIP_ESCAPE_SHRIMP = lean(-25, -55, [-28, -22, 95, 115], [140, 40, 100, -5]);
const TOP_KNEEL = lean(15, 30, [20, 30, 25, 35], [0, -105, 90, 0]);
const FLATTENED = lean(82, 25, [85, 95, 80, 90], [-88, -88, -86, -86]);
const TIPPING = lean(-35, -15, [60, 130, 50, 140], [40, 20, 30, 10]);
const ON_THE_BACK = lean(-80, -30, [150, 175, 140, 170], [130, 170, 120, 175]);
const COLLAR_TIE = lean(5, 15, [80, 125, 60, 95], [18, -5, -18, -8]);
const STAND_UP = BJJ_FRAMES['technical-stand-up'].slice(1);

function windupFrames(move: CombatMove | undefined): readonly Frame[] {
  switch (move) {
    case 'double-leg':
    case 'single-leg':
      return [STAND, STANCE, LEVEL_CHANGE];
    case 'body-lock':
      return [STAND, STANCE, BODY_LOCK_STEP];
    case 'sprawl':
      return [STAND, GUARD, SPRAWL_ENTRY];
    case 'frame':
      return [STAND, GUARD, FRAME_UP];
    case 'hip-escape':
      return [STAND, GUARD, HIP_ESCAPE_SIT];
    case undefined:
      return [STAND, GUARD, GUARD];
  }
}

function actionFrames(move: CombatMove | undefined, result: CombatResult | undefined, start: Frame): readonly Frame[] {
  if (result === 'lost') return [start, TIPPING, ON_THE_BACK, ON_THE_BACK];
  switch (move) {
    case 'double-leg':
      return [start, DOUBLE_LEG_SHOT, DOUBLE_LEG_DRIVE];
    case 'single-leg':
      return [start, SINGLE_LEG_CLASP, SINGLE_LEG_CLASP, SINGLE_LEG_LIFT];
    case 'body-lock':
      return [start, BODY_LOCK, BODY_LOCK_TRIP];
    case 'sprawl':
      return [start, SPRAWL, SPRAWL];
    case 'frame':
      return [start, FRAME_PUSH, FRAME_PUSH];
    case 'hip-escape':
      return [start, HIP_ESCAPE_POST, HIP_ESCAPE_SHRIMP];
    case undefined:
      return [start, GUARD];
  }
}

function recoveryFrames(role: CombatRole, move: CombatMove | undefined, result: CombatResult | undefined, start: Frame): readonly Frame[] {
  if (result === 'won') return [start, TOP_KNEEL, TOP_KNEEL, STAND];
  if (result === 'lost') return [start, ON_THE_BACK, ...STAND_UP];
  if (result === 'draw') return [start, COLLAR_TIE, COLLAR_TIE, STAND];
  if (role === 'attacker' && result === 'defended' && move === 'double-leg') return [start, FLATTENED, FLATTENED, STAND];
  if (move === 'hip-escape') return [start, ...STAND_UP];
  return [start, STANCE, STAND];
}

function combatFrame({ role, move, result, elapsedMs }: PublicCombat): Frame {
  const windup = windupFrames(move);
  const windupEnd = windup.at(-1) ?? STAND;
  if (elapsedMs < WINDUP_MS) return blendFrames(windup, elapsedMs / WINDUP_MS);
  const action = actionFrames(move, result, windupEnd);
  if (elapsedMs < ACTION_MS) return blendFrames(action, (elapsedMs - WINDUP_MS) / (ACTION_MS - WINDUP_MS));
  return blendFrames(recoveryFrames(role, move, result, action.at(-1) ?? windupEnd), (elapsedMs - ACTION_MS) / (END_MS - ACTION_MS));
}

export function combatFacing(selfX: number, fighterXs: readonly number[]): Facing {
  const nearest = fighterXs.filter((x) => x !== selfX && Math.abs(x - selfX) <= REACH)
    .sort((a, b) => Math.abs(a - selfX) - Math.abs(b - selfX))[0];
  return nearest !== undefined && nearest < selfX ? -1 : 1;
}

export function combatActorPlace(action: PublicCombat, { middleX, floorY, size }: BjjPlacement, facing: Facing): BjjActorPlace {
  const frame = combatFrame(action);
  const pose = { ...toPose(frame), turn: facing };
  const unit = size / PERSON_FRAME;
  const { middle, bottom } = turnedExtent(pose, frame.angle);
  const standing = 1 - Math.min(1, Math.max(0, Math.min(action.elapsedMs, END_MS - action.elapsedMs) / STANDING_LIFT_MS));
  return {
    x: middleX - unit * middle + facing * unit * frame.shift,
    y: floorY - unit * bottom - unit * (PERSON_FRAME - SOLE_Y) * standing,
    size, angle: facing * frame.angle, pose,
  };
}

export type CombatFighter = Readonly<{ combat: PublicCombat; middleX: number; floorY: number; size: number; facing: Facing }>;
export type CombatBody = Readonly<{
  head: Point; chest: Point; hips: Point;
  hands: readonly [Point, Point]; knees: readonly [Point, Point]; feet: readonly [Point, Point];
}>;
export type CombatFigure = BjjActorPlace & Readonly<{ body: CombatBody }>;

export function combatTargetOnSide(_selfX: number, _facing: Facing, _peers: readonly Readonly<{ id: number; x: number }>[]): number | undefined {
  return undefined;
}

export function combatFigures(fighters: readonly CombatFighter[]): readonly CombatFigure[] {
  return fighters.map(({ middleX, floorY, size }) => {
    const point = { x: middleX, y: floorY };
    return {
      x: middleX - size / 2, y: floorY - size, size, angle: 0, pose: toPose(STAND),
      body: { head: point, chest: point, hips: point, hands: [point, point], knees: [point, point], feet: [point, point] },
    };
  });
}

// the one who does the move is black, the partner grey, as the black pictures of the other buttons
const DOER = 0x000000;
const PARTNER = 0x8c8c8c;

function iconPerson(g: Phaser.GameObjects.Graphics, points: readonly number[], color: number): void {
  const [x = 0, y = 0, hipX = 0, hipY = 0, handX = 0, handY = 0, footX = 0, footY = 0] = points;
  g.fillStyle(color).fillCircle(x, y - 9, 6).lineStyle(8, color).lineBetween(x, y, hipX, hipY)
    .lineStyle(5, color).lineBetween(x, y + 2, handX, handY).lineBetween(hipX, hipY, footX, footY);
}

// the key moment of each technique, inside the disc of a button
export function drawCombatIcon(g: Phaser.GameObjects.Graphics, move: CombatMove): void {
  g.clear().lineStyle(2, PARTNER).lineBetween(-36, 24, 36, 24);
  switch (move) {
    case 'double-leg':
      iconPerson(g, [15, -12, 15, 7, -5, 2, 22, 23], PARTNER);
      iconPerson(g, [-12, 3, -30, 14, 20, 12, -15, 23], DOER);
      g.lineStyle(5, DOER).lineBetween(-12, 5, 20, 18); break;
    case 'single-leg':
      iconPerson(g, [15, -12, 17, 5, -4, 3, 32, 23], PARTNER);
      g.lineStyle(5, PARTNER).lineBetween(17, 5, -2, 12);
      iconPerson(g, [-12, -2, -25, 12, 0, 10, -12, 23], DOER); break;
    case 'body-lock':
      iconPerson(g, [12, -12, 16, 8, -6, 2, 24, 23], PARTNER);
      iconPerson(g, [-8, -12, -12, 8, 20, 3, 3, 23], DOER);
      g.lineStyle(5, DOER).lineBetween(-8, -6, 20, 3); break;
    case 'sprawl':
      iconPerson(g, [23, 4, 35, 14, 4, 18, 30, 23], PARTNER);
      iconPerson(g, [12, 10, -17, 6, 28, 23, -36, 23], DOER); break;
    case 'frame':
      iconPerson(g, [20, -12, 23, 8, 5, -5, 28, 23], PARTNER);
      iconPerson(g, [-15, -12, -18, 8, 3, -10, -24, 23], DOER);
      g.lineStyle(5, DOER).lineBetween(3, -10, 3, 3); break;
    case 'hip-escape':
      iconPerson(g, [-26, 13, -2, 20, -14, 2, 18, 7], DOER);
      g.lineStyle(4, DOER).lineBetween(26, 13, 36, 13).lineBetween(26, 13, 31, 8).lineBetween(26, 13, 31, 18); break;
  }
}

import type * as Phaser from 'phaser';
import { combatPlace } from '../combat';
import type { CombatMove, CombatPosition, CombatResult, CombatRole, PublicCombat, PublicCombatHold } from '../meet/gameplay';
import { PERSON_FRAME, radians } from '../person-motion';
import { type Angles, BJJ_FRAMES, type BjjActorPlace, type BjjPlacement, blendFrames, type Frame, STAND, toPose } from './bjj-movement';
import { FOREARM, MIDDLE_X, type Point, SHOULDER_Y, SOLE_Y, type TurnedBody, turnedBody, turnedExtent, UPPER_ARM } from './person-limbs';

export type Facing = -1 | 1;

// in world units between the middles of two bodies: chest to chest is about 120, and a short step more
const REACH = 150;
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
// the leg that the winner of a single-leg holds, against the body
const HELD_LEG = [65, 10] as const;
const STAND_UP = BJJ_FRAMES['technical-stand-up'].slice(1);
// the base pictures of the ground positions: opponent down is the picture a takedown ends in
const GUARD_TOP = lean(5, 25, [45, 75, 50, 80], [0, -100, 8, -96]);
const GUARD_BOTTOM = lean(-80, -30, [150, 175, 140, 170], [150, 205, 140, 210]);
const SIDE_TOP = lean(58, 20, [80, 120, 75, 115], [-30, -105, -45, -100]);
const MOUNT_TOP = lean(4, 0, [35, 70, 40, 75], [35, -100, 30, -95]);
const POSITION_FRAMES: Readonly<Record<CombatPosition, Readonly<{ top: Frame; bottom: Frame }>>> = {
  down: { top: TOP_KNEEL, bottom: ON_THE_BACK },
  guard: { top: GUARD_TOP, bottom: GUARD_BOTTOM },
  'side-control': { top: SIDE_TOP, bottom: ON_THE_BACK },
  mount: { top: MOUNT_TOP, bottom: ON_THE_BACK },
};
// of the length of a person, how high above the hips of the fighter underneath the hips of the top fighter stay
const TOP_CLEARANCE = 0.1;

function positionFrame(position: CombatPosition, top: boolean): Frame {
  return POSITION_FRAMES[position][top ? 'top' : 'bottom'];
}

type Change = Readonly<{ angle?: number; arms?: Angles; legs?: Angles }>;

function changed(frame: Frame, { angle = 0, arms = [0, 0, 0, 0], legs = [0, 0, 0, 0] }: Change): Frame {
  return {
    angle: frame.angle + angle, shift: frame.shift,
    arms: [frame.arms[0] + arms[0], frame.arms[1] + arms[1], frame.arms[2] + arms[2], frame.arms[3] + arms[3]],
    legs: [frame.legs[0] + legs[0], frame.legs[1] + legs[1], frame.legs[2] + legs[2], frame.legs[3] + legs[3]],
  };
}

// the key change of a ground move against the base picture of its position
function groundKey(move: CombatMove | undefined, base: Frame): Frame {
  switch (move) {
    case 'closed-guard': return changed(base, { legs: [40, 30, 50, 25] });
    case 'knee-cut': return changed(base, { angle: 10, legs: [55, 40, -10, 5] });
    case 'mount': return changed(base, { angle: -10, legs: [10, 0, 85, 60] });
    case 'toreando': return changed(base, { angle: 12, arms: [-25, -45, -20, -40] });
    case 'armbar': return changed(base, { angle: -10, arms: [-30, -20, -25, -15], legs: [20, 10, 95, 60] });
    case 'triangle': return changed(base, { legs: [55, 40, 70, 45] });
    case 'scissor-sweep': return changed(base, { legs: [45, 20, -45, -20] });
    case 'americana': return changed(base, { arms: [20, -60, 10, -70] });
    case 'kimura': return changed(base, { arms: [10, 60, 25, 70] });
    case 'collar-choke': return changed(base, { angle: 8, arms: [30, -40, 35, -35] });
    case 'technical-stand-up': return changed(base, { angle: 35, arms: [-40, -20, 20, 0], legs: [-40, -30, 30, 20] });
    case 'knee-shield': return changed(base, { legs: [50, 30, 0, 0] });
    case 'posture': return changed(base, { angle: -12, arms: [-20, 30, -20, 30] });
    case 'base': return changed(base, { legs: [-15, 10, 20, -10], arms: [-40, -30, -40, -30] });
    case 'elbow-tuck': return changed(base, { arms: [-40, 40, -40, 40] });
    case 'bridge': return changed(base, { angle: -18, legs: [20, -15, 20, -15] });
    case 'hip-escape': return changed(base, { angle: 10, legs: [-25, 30, -15, 35], arms: [-20, -10, 30, 20] });
    case 'double-leg':
    case 'single-leg':
    case 'body-lock':
    case 'sprawl':
    case 'frame':
    case undefined:
      return base;
  }
}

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
    case 'closed-guard':
    case 'knee-cut':
    case 'mount':
    case 'toreando':
    case 'armbar':
    case 'triangle':
    case 'scissor-sweep':
    case 'americana':
    case 'kimura':
    case 'collar-choke':
    case 'technical-stand-up':
    case 'knee-shield':
    case 'posture':
    case 'base':
    case 'elbow-tuck':
    case 'bridge':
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
    case 'closed-guard':
    case 'knee-cut':
    case 'mount':
    case 'toreando':
    case 'armbar':
    case 'triangle':
    case 'scissor-sweep':
    case 'americana':
    case 'kimura':
    case 'collar-choke':
    case 'technical-stand-up':
    case 'knee-shield':
    case 'posture':
    case 'base':
    case 'elbow-tuck':
    case 'bridge':
    case undefined:
      return [start, GUARD];
  }
}

function recoveryFrames(role: CombatRole, move: CombatMove | undefined, result: CombatResult | undefined, start: Frame): readonly Frame[] {
  if (result === 'won') return [start, TOP_KNEEL, TOP_KNEEL];
  if (result === 'lost') return [start, ON_THE_BACK, ON_THE_BACK];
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

// a partner at the same place counts on both sides
export function combatTargetOnSide(selfX: number, facing: Facing, peers: readonly Readonly<{ id: number; x: number }>[]): number | undefined {
  return peers.filter(({ x }) => facing * (x - selfX) >= 0 && Math.abs(x - selfX) < REACH)
    .sort((a, b) => Math.abs(a.x - selfX) - Math.abs(b.x - selfX))[0]?.id;
}

// a fighter in a position carries its hold, also between exchanges, when it has no exchange
export type CombatFighter = Readonly<{ combat?: PublicCombat; middleX: number; floorY: number; size: number; facing: Facing; hold?: PublicCombatHold }>;
type Engaged = CombatFighter & Readonly<{ combat: PublicCombat }>;
// the ordinary standing picture of a fighter with no exchange
const STILL: PublicCombat = { id: 0, role: 'defender', phase: 'windup', elapsedMs: 0, durationMs: END_MS };
export type CombatBody = TurnedBody;
export type CombatFigure = BjjActorPlace & Readonly<{ body: CombatBody }>;

// the moments of a pair, in ms of the exchange: the hold grows between the first two and fades between the last two
type Hold = readonly [number, number, number, number];

const GRIP_WON: Hold = [950, 1100, 1450, 1650];
const GRIP_STOPPED: Hold = [950, 1080, 1150, 1300];
const FRAMING: Hold = [950, 1100, 1400, 1600];
const CLINCH: Hold = [1050, 1300, 1750, 1900];
const SPRAWL_ON_TOP: Hold = [1000, 1250, 1600, 1850];
// the winner comes over the partner between these moments and stays there
const WINNER_ON_TOP = [1250, 1500] as const;
// a hand of a ground move holds its partner between these moments
const GROUND_GRIP: Hold = [950, 1150, 1350, 1650];
// of the length of a person, how far from the partner's grip point the attacker's shoulder stays while it holds
const GRIP_DISTANCE = 0.2;
// of the length of a person, how high above the shooter's back the chest of the sprawl rests
const SPRAWL_HEIGHT = 0.08;

// the frame and the place of one fighter, all in the frame of a fighter who faces right
type Posed = Readonly<{
  fighter: CombatFighter; facing: Facing; frame: Frame;
  // in window pixels, toward the partner and up
  shift: number; lift: number;
  // how much of the lift to the standing line the soles get
  standing: number;
}>;

function smooth(value: number, from: number, to: number): number {
  const share = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return (1 - Math.cos(Math.PI * share)) / 2;
}

function holdAt(ms: number, [inFrom, inTo, outFrom, outTo]: Hold): number {
  return smooth(ms, inFrom, inTo) * (1 - smooth(ms, outFrom, outTo));
}

// the place of a fighter comes from its own frame; the arms that reach the partner do not move it
function figureOf({ fighter: { middleX, floorY, size }, facing, frame, shift, lift, standing }: Posed, arms: Angles = frame.arms): CombatFigure {
  const unit = size / PERSON_FRAME;
  const { middle, bottom } = turnedExtent(toPose(frame), frame.angle);
  const left = middleX - unit * middle + unit * frame.shift + shift;
  const top = floorY - unit * bottom - unit * (PERSON_FRAME - SOLE_Y) * standing - lift;
  const turn = radians(frame.angle);
  // the one who faces left is the mirror picture around its own middle
  const toWindow = ({ x, y }: Point): Point => {
    const rightX = left + unit * (x * Math.cos(turn) - y * Math.sin(turn));
    return { x: facing === 1 ? rightX : 2 * middleX - rightX, y: top + unit * (x * Math.sin(turn) + y * Math.cos(turn)) };
  };
  const pose = { ...toPose({ ...frame, arms }), turn: facing };
  const body = turnedBody(pose);
  return {
    x: facing === 1 ? left : 2 * middleX - left - 2 * unit * middle, y: top,
    size, angle: facing * frame.angle, pose,
    body: {
      head: toWindow(body.head), chest: toWindow(body.chest), hips: toWindow(body.hips),
      hands: [toWindow(body.hands[0]), toWindow(body.hands[1])],
      knees: [toWindow(body.knees[0]), toWindow(body.knees[1])],
      feet: [toWindow(body.feet[0]), toWindow(body.feet[1])],
    },
  };
}

// a window point in the frame of the posed fighter
function toFrame({ fighter: { middleX, size }, facing, frame, shift }: Posed, figure: CombatFigure, { x, y }: Point): Point {
  const unit = size / PERSON_FRAME;
  const { middle } = turnedExtent(toPose(frame), frame.angle);
  const left = middleX - unit * middle + unit * frame.shift + shift;
  const dx = ((facing === 1 ? x : 2 * middleX - x) - left) / unit;
  const dy = (y - figure.y) / unit;
  const turn = radians(frame.angle);
  return { x: dx * Math.cos(turn) + dy * Math.sin(turn), y: -dx * Math.sin(turn) + dy * Math.cos(turn) };
}

// the angles of an arm of the frame whose hand reaches the point, or comes as near as it can
function armTo(target: Point): readonly [number, number] {
  const dx = target.x - MIDDLE_X;
  const dy = target.y - SHOULDER_Y;
  const reach = Math.max(UPPER_ARM - FOREARM + 0.001, Math.min(UPPER_ARM + FOREARM - 0.001, Math.hypot(dx, dy)));
  const upper = Math.atan2(dx, dy) - Math.acos((UPPER_ARM ** 2 + reach ** 2 - FOREARM ** 2) / (2 * UPPER_ARM * reach));
  const elbow = { x: UPPER_ARM * Math.sin(upper), y: UPPER_ARM * Math.cos(upper) };
  return [degrees(upper), degrees(Math.atan2(dx - elbow.x, dy - elbow.y))];
}

function degrees(angle: number): number {
  return (angle * 180) / Math.PI;
}

function mix(from: number, to: number, share: number): number {
  return from + share * (to - from);
}

type Grip = Readonly<{ hold: number; points: (partner: CombatBody) => readonly [Point, Point] }>;

function along(from: Point, to: Point, share: number): Point {
  return { x: mix(from.x, to.x, share), y: mix(from.y, to.y, share) };
}

// where the hands of a fighter go on its partner, and how firmly at this moment
function gripOf(own: PublicCombat): Grip | undefined {
  const ms = own.elapsedMs;
  if (own.result === 'draw') {
    return { hold: holdAt(ms, CLINCH), points: ({ head, chest }) => [along(head, chest, 0.6), along(head, chest, 0.9)] };
  }
  if (own.move === 'frame' && (own.result === 'defended' || own.result === 'escaped')) {
    return { hold: holdAt(ms, FRAMING), points: ({ head, chest, hips }) => [along(head, chest, 0.85), along(chest, hips, 0.25)] };
  }
  if (own.role !== 'attacker' || own.result === undefined || own.result === 'lost' || own.result === 'cancelled' || own.result === 'practice') return undefined;
  const hold = holdAt(ms, own.result === 'won' ? GRIP_WON : GRIP_STOPPED);
  switch (own.move) {
    case 'double-leg':
      return { hold, points: ({ hips, knees }) => [along(hips, knees[0], 0.6), along(hips, knees[1], 0.6)] };
    case 'single-leg':
      return { hold, points: ({ knees, feet }) => [along(knees[0], feet[0], 0.15), along(knees[0], feet[0], 0.45)] };
    case 'body-lock':
      return { hold, points: ({ hips, chest }) => [along(hips, chest, 0.2), along(hips, chest, 0.3)] };
    case 'sprawl':
    case 'frame':
    case 'hip-escape':
    case 'closed-guard':
    case 'knee-cut':
    case 'mount':
    case 'toreando':
    case 'armbar':
    case 'triangle':
    case 'scissor-sweep':
    case 'americana':
    case 'kimura':
    case 'collar-choke':
    case 'technical-stand-up':
    case 'knee-shield':
    case 'posture':
    case 'base':
    case 'elbow-tuck':
    case 'bridge':
    case undefined:
      return undefined;
  }
}
// the lift to the standing line at the start and the end of an exchange, only at an end that stands
function standingShare(ms: number, startStands: boolean, endStands: boolean): number {
  const share = 1 - Math.min(1, Math.max(0, Math.min(ms, END_MS - ms) / STANDING_LIFT_MS));
  return (ms < END_MS / 2 ? startStands : endStands) ? share : 0;
}

function engaged(fighter: CombatFighter): fighter is Engaged {
  return fighter.combat !== undefined;
}

function alone(fighter: CombatFighter): CombatFigure {
  const { hold } = fighter;
  if (hold !== undefined) return figureOf({ fighter, facing: fighter.facing, frame: positionFrame(hold.position, hold.top), shift: 0, lift: 0, standing: 0 });
  const combat = fighter.combat ?? STILL;
  const result = combat.result;
  return figureOf({ fighter, facing: fighter.facing, frame: combatFrame(combat), shift: 0, lift: 0,
    standing: standingShare(combat.elapsedMs, true, result !== 'won' && result !== 'lost') });
}

// the held leg of the loser of a single-leg goes up into the hands of the winner
function withHeldLeg(frame: Frame, own: PublicCombat, partner: PublicCombat): Frame {
  if (own.result !== 'lost' || partner.move !== 'single-leg' || partner.result !== 'won') return frame;
  const lifted = holdAt(own.elapsedMs, GRIP_WON);
  const [upper, lower, farUpper, farLower] = frame.legs;
  return { ...frame, legs: [mix(upper, HELD_LEG[0], lifted), mix(lower, HELD_LEG[1], lifted), farUpper, farLower] };
}

function middleOf(a: Point, b: Point): Point {
  return along(a, b, 0.5);
}

// toward the partner, in window pixels, as far as the fighter moves to hold it
function closing(posed: Posed, grip: Grip | undefined, partner: CombatBody): number {
  if (grip === undefined || grip.hold === 0) return 0;
  const [first, second] = grip.points(partner);
  const target = middleOf(first, second);
  const { chest } = figureOf(posed).body;
  return grip.hold * (posed.facing * (target.x - chest.x) - GRIP_DISTANCE * posed.fighter.size);
}

// the winner over the loser on its back, and the sprawl over the shooter
function onTopOf(posed: Posed, partner: CombatBody): Posed {
  const { size } = posed.fighter;
  const combat = posed.fighter.combat ?? STILL;
  const own = figureOf(posed).body;
  const middle = middleOf(partner.head, partner.hips);
  if (combat.move === 'sprawl' && combat.result === 'defended') {
    const hold = holdAt(combat.elapsedMs, SPRAWL_ON_TOP);
    const top = Math.min(partner.chest.y, partner.hips.y) - SPRAWL_HEIGHT * size;
    return { ...posed, shift: posed.shift + hold * posed.facing * (middle.x - own.chest.x), lift: posed.lift + hold * Math.max(0, own.chest.y - top) };
  }
  if (combat.result === 'won') {
    const hold = smooth(combat.elapsedMs, WINNER_ON_TOP[0], WINNER_ON_TOP[1]);
    return { ...posed, shift: posed.shift + hold * posed.facing * (middle.x - own.hips.x),
      lift: posed.lift + hold * Math.max(0, own.hips.y - (partner.hips.y - TOP_CLEARANCE * size)) };
  }
  return posed;
}

// the top fighter of a position over the fighter on its back
function placed(position: CombatPosition, top: Posed, bottom: CombatBody): Posed {
  const own = figureOf(top).body;
  const target = position === 'mount' || position === 'guard' ? bottom.hips : middleOf(bottom.head, bottom.hips);
  return { ...top, shift: top.shift + top.facing * (target.x - own.hips.x),
    lift: top.lift + Math.max(0, own.hips.y - (bottom.hips.y - TOP_CLEARANCE * top.fighter.size)) };
}

function reaching(posed: Posed, grip: Grip | undefined, partner: CombatBody): CombatFigure {
  const figure = figureOf(posed);
  if (grip === undefined || grip.hold === 0) return figure;
  const [first, second] = grip.points(partner).map((point) => armTo(toFrame(posed, figure, point)));
  const [upper, lower, farUpper, farLower] = posed.frame.arms;
  return figureOf(posed, [
    mix(upper, first?.[0] ?? upper, grip.hold), mix(lower, first?.[1] ?? lower, grip.hold),
    mix(farUpper, second?.[0] ?? farUpper, grip.hold), mix(farLower, second?.[1] ?? farLower, grip.hold),
  ]);
}

type Pair<T> = readonly [T, T];

// both fighters of one standing exchange turn to each other and act on each other
function standingPair(one: Engaged, two: Engaged, [facing, other]: Pair<Facing>): Pair<CombatFigure> {
  const base = (fighter: Engaged, side: Facing, partner: Engaged): Posed => {
    const result = fighter.combat.result;
    return { fighter, facing: side, frame: withHeldLeg(combatFrame(fighter.combat), fighter.combat, partner.combat), shift: 0, lift: 0,
      standing: standingShare(fighter.combat.elapsedMs, true, result !== 'won' && result !== 'lost') };
  };
  const firstBase = base(one, facing, two);
  const secondBase = base(two, other, one);
  const firstGrip = gripOf(one.combat);
  const secondGrip = gripOf(two.combat);
  // when both close the gap, each goes half the way
  const share = (firstGrip?.hold ?? 0) > 0 && (secondGrip?.hold ?? 0) > 0 ? 0.5 : 1;
  const firstClosed = { ...firstBase, shift: share * closing(firstBase, firstGrip, figureOf(secondBase).body) };
  const secondClosed = { ...secondBase, shift: share * closing(secondBase, secondGrip, figureOf(firstBase).body) };
  const secondPosed = onTopOf(secondClosed, figureOf(firstClosed).body);
  const firstPosed = onTopOf(firstClosed, figureOf(secondPosed).body);
  return [
    reaching(firstPosed, firstGrip, figureOf(secondPosed).body),
    reaching(secondPosed, secondGrip, figureOf(firstPosed).body),
  ];
}

// the two fighters of a position, the top one placed over the one on its back
function arranged(fighters: Pair<CombatFighter>, sides: Pair<Facing>, frames: Pair<Frame>, position: CombatPosition, top: 0 | 1, standing: number): Pair<Posed> {
  const posed = (index: 0 | 1): Posed => ({ fighter: fighters[index], facing: sides[index], frame: frames[index], shift: 0, lift: 0, standing });
  const bottom = top === 0 ? 1 : 0;
  const lower = posed(bottom);
  const upper = placed(position, posed(top), figureOf(lower).body);
  return top === 0 ? [upper, lower] : [lower, upper];
}

// where the pair of an exchange lies when it ends, and which of the two is on top; no position is standing
type Place = Readonly<{ position?: CombatPosition; top: 0 | 1 }>;

function endPlace(position: CombatPosition | undefined, top: 0 | 1, [one, two]: Pair<Engaged>): Place {
  const stay: Place = { ...(position === undefined ? {} : { position }), top };
  const results = [one.combat.result, two.combat.result];
  if (results.includes('cancelled') || results.includes('practice')) return { top };
  const winner = results.indexOf('won');
  const lead = winner >= 0 ? winner : [one, two].findIndex(({ combat }) => combat.role === 'attacker');
  const leader = lead === 0 ? one : lead === 1 ? two : undefined;
  if (leader?.combat.move === undefined || leader.combat.result === undefined) return stay;
  const place = combatPlace(position, leader.combat.move, leader.combat.result);
  if (place === undefined) return stay;
  const onTop: 0 | 1 = (lead === 0) === place.attackerTop ? 0 : 1;
  return { ...(place.position === undefined ? {} : { position: place.position }), top: onTop };
}

// where the hands of a ground move go on the partner
function groundGripOf(own: PublicCombat): Grip | undefined {
  if (own.result === undefined || own.result === 'cancelled' || own.result === 'practice') return undefined;
  const hold = holdAt(own.elapsedMs, GROUND_GRIP);
  switch (own.move) {
    case 'closed-guard':
    case 'knee-cut':
    case 'mount':
    case 'toreando':
    case 'scissor-sweep':
      return { hold, points: ({ hips, knees }) => [along(hips, knees[0], 0.5), along(hips, knees[1], 0.5)] };
    case 'armbar':
    case 'americana':
    case 'kimura':
      return { hold, points: ({ chest, hands }) => [along(chest, hands[0], 0.6), along(chest, hands[0], 0.9)] };
    case 'triangle':
    case 'collar-choke':
      return { hold, points: ({ head, chest }) => [along(head, chest, 0.55), along(head, chest, 0.75)] };
    case 'knee-shield':
    case 'posture':
    case 'base':
    case 'bridge':
    case 'hip-escape':
      return { hold, points: ({ chest, hips }) => [along(chest, hips, 0.2), along(chest, hips, 0.5)] };
    case 'double-leg':
    case 'single-leg':
    case 'body-lock':
    case 'sprawl':
    case 'frame':
    case 'technical-stand-up':
    case 'elbow-tuck':
    case undefined:
      return undefined;
  }
}

// the frames of one fighter of a ground exchange: the start picture, the key change of its move, the next picture
function groundFrame(combat: PublicCombat, start: Frame, end: Frame | undefined): Frame {
  const key = groundKey(combat.move, start);
  const ms = combat.elapsedMs;
  if (ms < WINDUP_MS) return blendFrames([start, start], 0);
  if (ms < ACTION_MS) return blendFrames([start, key, key], (ms - WINDUP_MS) / (ACTION_MS - WINDUP_MS));
  const recovery = end === undefined ? (start === ON_THE_BACK || start === GUARD_BOTTOM ? [key, ...STAND_UP] : [key, STANCE, STAND]) : [key, end];
  return blendFrames(recovery, (ms - ACTION_MS) / (END_MS - ACTION_MS));
}

// an exchange in a position goes from the picture of that position to the picture of the place its result leads to
function groundPair(fighters: Pair<Engaged>, sides: Pair<Facing>, position: CombatPosition, top: 0 | 1): Pair<CombatFigure> {
  const ms = fighters[0].combat.elapsedMs;
  const end = endPlace(position, top, fighters);
  const endPosition = end.position;
  const standing = standingShare(ms, false, endPosition === undefined);
  const starts: Pair<Frame> = [positionFrame(position, top === 0), positionFrame(position, top === 1)];
  const ends: Pair<Frame | undefined> = endPosition === undefined ? [undefined, undefined] :
    [positionFrame(endPosition, end.top === 0), positionFrame(endPosition, end.top === 1)];
  const from = arranged(fighters, sides, starts, position, top, standing);
  const to = endPosition === undefined ? from.map((posed) => ({ ...posed, shift: 0, lift: 0 })) :
    arranged(fighters, sides, [ends[0] ?? starts[0], ends[1] ?? starts[1]], endPosition, end.top, standing);
  const share = smooth(ms, ACTION_MS, END_MS);
  const posed = (index: 0 | 1): Posed => ({
    fighter: fighters[index], facing: sides[index], standing,
    frame: groundFrame(fighters[index].combat, starts[index], ends[index]),
    shift: mix(from[index].shift, to[index]?.shift ?? 0, share), lift: mix(from[index].lift, to[index]?.lift ?? 0, share),
  });
  const first = posed(0);
  const second = posed(1);
  return [
    reaching(first, groundGripOf(fighters[0].combat), figureOf(second).body),
    reaching(second, groundGripOf(fighters[1].combat), figureOf(first).body),
  ];
}

// the two fighters of a pair turn to each other: an exchange from standing, an exchange in a position, or a position between exchanges
function pairFigures(one: CombatFighter, two: CombatFighter): Pair<CombatFigure> {
  const facing: Facing = two.middleX > one.middleX ? 1 : two.middleX < one.middleX ? -1 : one.facing;
  const sides: Pair<Facing> = [facing, facing === 1 ? -1 : 1];
  const hold = one.hold !== undefined && two.hold !== undefined && one.hold.id === two.hold.id && one.hold.top !== two.hold.top ? one.hold : undefined;
  const exchange = engaged(one) && engaged(two) && one.combat.id === two.combat.id;
  if (hold === undefined) return engaged(one) && engaged(two) && exchange ? standingPair(one, two, sides) : [alone(one), alone(two)];
  const top: 0 | 1 = hold.top ? 0 : 1;
  if (engaged(one) && engaged(two) && exchange) return groundPair([one, two], sides, hold.position, top);
  const [first, second] = arranged([one, two], sides, [positionFrame(hold.position, top === 0), positionFrame(hold.position, top === 1)], hold.position, top, 0);
  return [figureOf(first), figureOf(second)];
}

function together(one: CombatFighter, two: CombatFighter): boolean {
  if (one.combat !== undefined && two.combat !== undefined && one.combat.id === two.combat.id) return true;
  return one.hold !== undefined && two.hold !== undefined && one.hold.id === two.hold.id && one.hold.top !== two.hold.top;
}

// fighters that share an exchange or a position are a pair; the figures come in the order of the fighters
export function combatFigures(fighters: readonly CombatFighter[]): readonly CombatFigure[] {
  const paired = new Map<number, CombatFigure>();
  fighters.forEach((fighter, index) => {
    if (paired.has(index) || (fighter.combat === undefined && fighter.hold === undefined)) return;
    const partnerIndex = fighters.findIndex((other, at) => at > index && !paired.has(at) && together(fighter, other));
    const partner = fighters[partnerIndex];
    if (partner === undefined) return;
    const [own, other] = pairFigures(fighter, partner);
    paired.set(index, own).set(partnerIndex, other);
  });
  return fighters.map((fighter, index) => paired.get(index) ?? alone(fighter));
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
    case 'closed-guard':
      lyingPartner(g, false);
      iconPerson(g, [-4, -8, 0, 10, 12, 4, 6, 23], PARTNER);
      g.lineStyle(5, DOER).lineBetween(-14, 18, 4, 8).lineBetween(4, 8, 14, 16); break;
    case 'knee-cut':
      lyingPartner(g, true);
      iconPerson(g, [-6, -10, 0, 8, 14, 10, 22, 18], DOER);
      g.lineStyle(5, DOER).lineBetween(0, 8, -14, 22); break;
    case 'mount':
      lyingPartner(g, true);
      iconPerson(g, [-2, -16, 0, 6, 10, 4, -14, 22], DOER);
      g.lineStyle(5, DOER).lineBetween(0, 6, 14, 22); break;
    case 'toreando':
      lyingPartner(g, true);
      iconPerson(g, [-18, -12, -16, 8, 8, 14, -24, 23], DOER);
      g.lineStyle(5, DOER).lineBetween(-16, -8, 10, 6); break;
    case 'armbar':
      lyingPartner(g, false);
      iconPerson(g, [-22, 16, 2, 18, 10, -8, 24, -4], DOER);
      g.lineStyle(5, PARTNER).lineBetween(8, -8, 22, -14); break;
    case 'triangle':
      lyingPartner(g, false);
      iconPerson(g, [8, -4, 12, 12, 0, 2, 22, 23], PARTNER);
      g.lineStyle(5, DOER).lineBetween(-12, 18, 4, -10).lineBetween(4, -10, 14, -4); break;
    case 'scissor-sweep':
      lyingPartner(g, false);
      iconPerson(g, [10, -8, 14, 10, 2, 4, 24, 23], PARTNER);
      g.lineStyle(5, DOER).lineBetween(-12, 18, 20, 6).lineBetween(-12, 18, 26, 22); break;
    case 'americana':
      lyingPartner(g, true);
      iconPerson(g, [-4, -10, 2, 10, 18, 8, -12, 23], DOER);
      g.lineStyle(5, PARTNER).lineBetween(16, 16, 18, 2); break;
    case 'kimura':
      lyingPartner(g, true);
      iconPerson(g, [-8, -10, -2, 10, 20, -2, -16, 23], DOER);
      g.lineStyle(5, PARTNER).lineBetween(16, 16, 24, 0); break;
    case 'collar-choke':
      lyingPartner(g, true);
      iconPerson(g, [0, -14, 4, 8, 22, 10, -10, 23], DOER);
      g.lineStyle(5, DOER).lineBetween(4, -10, 26, 16).lineBetween(14, -6, 20, 18); break;
    case 'technical-stand-up':
      iconPerson(g, [-6, -4, -2, 14, -22, 18, 16, 23], DOER);
      g.lineStyle(4, DOER).lineBetween(-30, 4, -30, -14).lineBetween(-30, -14, -35, -9).lineBetween(-30, -14, -25, -9); break;
    case 'knee-shield':
      lyingPartner(g, false);
      iconPerson(g, [18, -12, 20, 8, 4, 2, 26, 23], PARTNER);
      g.lineStyle(5, DOER).lineBetween(-12, 18, 4, 4).lineBetween(4, 4, 10, 18); break;
    case 'posture':
      lyingPartner(g, true);
      iconPerson(g, [-4, -20, -4, 8, 14, 12, -14, 23], DOER); break;
    case 'base':
      lyingPartner(g, true);
      iconPerson(g, [-6, -14, -6, 6, -26, 22, 16, 23], DOER);
      g.lineStyle(5, DOER).lineBetween(-6, 6, -22, 23); break;
    case 'elbow-tuck':
      iconPerson(g, [-22, 14, 6, 18, -10, 20, 26, 20], DOER);
      g.lineStyle(5, DOER).lineBetween(-14, 16, -18, 22); break;
    case 'bridge':
      iconPerson(g, [-26, 18, 0, 6, -30, 22, 22, 23], DOER);
      g.lineStyle(4, DOER).lineBetween(0, -2, 0, -16).lineBetween(0, -16, -5, -11).lineBetween(0, -16, 5, -11); break;
  }
}

// the partner on its back along the floor line, its head on the right or the left
function lyingPartner(g: Phaser.GameObjects.Graphics, headRight: boolean): void {
  const side = headRight ? 1 : -1;
  g.fillStyle(PARTNER).fillCircle(26 * side, 16, 6).lineStyle(7, PARTNER).lineBetween(18 * side, 18, -4 * side, 19)
    .lineStyle(5, PARTNER).lineBetween(-4 * side, 19, -24 * side, 14).lineBetween(-24 * side, 14, -34 * side, 22);
}

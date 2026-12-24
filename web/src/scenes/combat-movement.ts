import type * as Phaser from 'phaser';
import type { CombatMove, CombatResult, CombatRole, PublicCombat, PublicCombatHold } from '../meet/gameplay';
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
  if (result === 'won') return [start, TOP_KNEEL, TOP_KNEEL, STAND];
  if (result === 'lost') return [start, ON_THE_BACK, ON_THE_BACK, ...STAND_UP];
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
const WINNER_ON_TOP: Hold = [1250, 1500, 1650, 1850];
// of the length of a person, how far from the partner's grip point the attacker's shoulder stays while it holds
const GRIP_DISTANCE = 0.2;
// of the length of a person, how high above the shooter's back the chest of the sprawl rests
const SPRAWL_HEIGHT = 0.08;

// the frame and the place of one fighter, all in the frame of a fighter who faces right
type Posed = Readonly<{
  fighter: Engaged; facing: Facing; frame: Frame;
  // in window pixels, toward the partner and up
  shift: number; lift: number;
}>;

function smooth(value: number, from: number, to: number): number {
  const share = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return (1 - Math.cos(Math.PI * share)) / 2;
}

function holdAt(ms: number, [inFrom, inTo, outFrom, outTo]: Hold): number {
  return smooth(ms, inFrom, inTo) * (1 - smooth(ms, outFrom, outTo));
}

// the place of a fighter comes from its own frame; the arms that reach the partner do not move it
function figureOf({ fighter: { combat, middleX, floorY, size }, facing, frame, shift, lift }: Posed, arms: Angles = frame.arms): CombatFigure {
  const unit = size / PERSON_FRAME;
  const { middle, bottom } = turnedExtent(toPose(frame), frame.angle);
  const standing = 1 - Math.min(1, Math.max(0, Math.min(combat.elapsedMs, END_MS - combat.elapsedMs) / STANDING_LIFT_MS));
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
function alone(fighter: Engaged): CombatFigure {
  return figureOf({ fighter, facing: fighter.facing, frame: combatFrame(fighter.combat), shift: 0, lift: 0 });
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
  const { combat, size } = posed.fighter;
  const own = figureOf(posed).body;
  const middle = middleOf(partner.head, partner.hips);
  if (combat.move === 'sprawl' && combat.result === 'defended') {
    const hold = holdAt(combat.elapsedMs, SPRAWL_ON_TOP);
    const top = Math.min(partner.chest.y, partner.hips.y) - SPRAWL_HEIGHT * size;
    return { ...posed, shift: posed.shift + hold * posed.facing * (middle.x - own.chest.x), lift: posed.lift + hold * Math.max(0, own.chest.y - top) };
  }
  if (combat.result === 'won') {
    return { ...posed, shift: posed.shift + holdAt(combat.elapsedMs, WINNER_ON_TOP) * posed.facing * (middle.x - own.hips.x) };
  }
  return posed;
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

// both fighters of one exchange turn to each other and act on each other
function pairFigures(one: Engaged, two: Engaged): readonly [CombatFigure, CombatFigure] {
  const facing: Facing = two.middleX > one.middleX ? 1 : two.middleX < one.middleX ? -1 : one.facing;
  const base = (fighter: Engaged, side: Facing, partner: Engaged): Posed => ({
    fighter, facing: side, frame: withHeldLeg(combatFrame(fighter.combat), fighter.combat, partner.combat), shift: 0, lift: 0,
  });
  const firstBase = base(one, facing, two);
  const secondBase = base(two, facing === 1 ? -1 : 1, one);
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

// fighters that share an exchange are a pair; the figures come in the order of the fighters
export function combatFigures(fighters: readonly CombatFighter[]): readonly CombatFigure[] {
  const paired = new Map<number, CombatFigure>();
  const engaged = fighters.map((fighter): Engaged => ({ ...fighter, combat: fighter.combat ?? STILL }));
  engaged.forEach((fighter, index) => {
    if (paired.has(index) || fighters[index]?.combat === undefined) return;
    const partnerIndex = engaged.findIndex((other, at) => at > index && !paired.has(at) && fighters[at]?.combat !== undefined && other.combat.id === fighter.combat.id);
    const partner = engaged[partnerIndex];
    if (partner === undefined) return;
    const [own, other] = pairFigures(fighter, partner);
    paired.set(index, own).set(partnerIndex, other);
  });
  return engaged.map((fighter, index) => paired.get(index) ?? alone(fighter));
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

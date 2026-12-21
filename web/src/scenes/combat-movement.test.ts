import { describe, expect, it } from 'vitest';
import type { CombatMove, CombatResult, CombatRole, PublicCombat } from '../meet/gameplay';
import { type LimbPose, SHIN, THIGH } from '../person-motion';
import type { BjjActorPlace, BjjPlacement } from './bjj-movement';
import { combatActorPlace, combatFacing } from './combat-movement';
import { FOREARM, MIDDLE_X, SHOULDER_Y, UPPER_ARM } from './person-limbs';

const FRAME = 400;
const HIP_Y = 250;
const HEAD = { x: 203, y: 88 };
const PLACEMENT: BjjPlacement = { middleX: 500, floorY: 600, size: 400 };
const ACTION_MS = Array.from({ length: 46 }, (_, index) => 900 + index * 10);
const RECOVERY_MS = Array.from({ length: 60 }, (_, index) => 1350 + index * 10);
const KNEE_ON_MAT = 30;

type Point = Readonly<{ x: number; y: number }>;

function toward({ x, y }: Point, angle: number, length: number): Point {
  const turn = angle * Math.PI / 180;
  return { x: x + length * Math.sin(turn), y: y + length * Math.cos(turn) };
}

function figureOf(place: BjjActorPlace) {
  const turn = place.angle * Math.PI / 180;
  const floor = (PLACEMENT.floorY - place.y) * FRAME / place.size;
  const turned = ({ x, y }: Point): Point => ({ x: x * Math.cos(turn) - y * Math.sin(turn), y: x * Math.sin(turn) + y * Math.cos(turn) });
  const above = (point: Point) => ({ x: turned(point).x, height: floor - turned(point).y });
  const shoulderPoint = { x: MIDDLE_X, y: SHOULDER_Y };
  const hipPoint = { x: MIDDLE_X, y: HIP_Y };
  const wrist = ({ upper, lower }: LimbPose) => above(toward(toward(shoulderPoint, upper, UPPER_ARM), lower, FOREARM));
  const knee = ({ upper }: LimbPose) => above(toward(hipPoint, upper, THIGH));
  const ankle = ({ upper, lower }: LimbPose) => above(toward(toward(hipPoint, upper, THIGH), lower, SHIN));
  const { arms, legs } = place.pose;
  return {
    head: above(HEAD),
    shoulder: above(shoulderPoint),
    hip: above(hipPoint),
    wrists: [wrist(arms.left), wrist(arms.right)] as const,
    knees: [knee(legs.left), knee(legs.right)] as const,
    ankles: [ankle(legs.left), ankle(legs.right)] as const,
    legs: [legs.left, legs.right] as const,
  };
}

type Figure = ReturnType<typeof figureOf>;

function exchange(role: CombatRole, move: CombatMove | undefined, result: CombatResult | undefined, elapsedMs: number): PublicCombat {
  return {
    id: 1, role, elapsedMs, durationMs: 1950,
    phase: elapsedMs < 900 ? 'windup' : elapsedMs < 1350 ? 'action' : 'recovery',
    ...(move === undefined ? {} : { move }), ...(result === undefined ? {} : { result }),
  };
}

function figuresAt(role: CombatRole, move: CombatMove | undefined, result: CombatResult | undefined, times: readonly number[]): Figure[] {
  return times.map((elapsedMs) => figureOf(combatActorPlace(exchange(role, move, result, elapsedMs), PLACEMENT, 1)));
}

const kneeOnMat = (figure: Figure) => Math.min(...figure.knees.map(({ height }) => height)) <= KNEE_ON_MAT;
const handsAhead = (figure: Figure, by: number) => figure.wrists.every(({ x }) => x - figure.shoulder.x >= by);
const handsTogether = (figure: Figure) => Math.hypot(figure.wrists[0].x - figure.wrists[1].x, figure.wrists[0].height - figure.wrists[1].height) <= 30;
const lying = (figure: Figure) => figure.head.height - figure.hip.height <= 60;

type Technique = Readonly<{ move: CombatMove; role: CombatRole; result: CombatResult; shows: string; check: (figure: Figure) => boolean }>;

const TECHNIQUES: readonly Technique[] = [
  {
    move: 'double-leg', role: 'attacker', result: 'won', shows: 'a deep shot with both hands low',
    check: (figure) => kneeOnMat(figure) && figure.head.x > figure.hip.x && handsAhead(figure, 20) &&
      figure.wrists.every(({ height }) => height <= figure.shoulder.height),
  },
  {
    move: 'single-leg', role: 'attacker', result: 'won', shows: 'a knee down with hands on one leg',
    check: (figure) => kneeOnMat(figure) && handsAhead(figure, 20) && handsTogether(figure),
  },
  {
    move: 'body-lock', role: 'attacker', result: 'won', shows: 'a waist lock with a leg trip',
    check: (figure) => handsAhead(figure, 20) && handsTogether(figure) &&
      figure.wrists.every(({ height }) => height >= figure.hip.height - 20 && height <= figure.shoulder.height) &&
      Math.abs(figure.legs[0].upper - figure.legs[1].upper) >= 30,
  },
  {
    move: 'sprawl', role: 'defender', result: 'defended', shows: 'the chest down and legs back',
    check: (figure) => figure.head.x - figure.hip.x >= 60 && lying(figure) &&
      figure.legs.every(({ upper, lower }) => Math.abs(lower - upper) <= 25) &&
      figure.ankles.every(({ x }) => x < figure.hip.x - 30),
  },
  {
    move: 'frame', role: 'defender', result: 'defended', shows: 'forearms out at chest height',
    check: (figure) => handsAhead(figure, 30) && figure.wrists.every(({ height }) => Math.abs(height - figure.shoulder.height) <= 50) &&
      Math.abs(figure.legs[0].upper - figure.legs[1].upper) >= 15,
  },
  {
    move: 'hip-escape', role: 'defender', result: 'defended', shows: 'the hips down and one hand posted',
    check: (figure) => figure.hip.height <= 55 && Math.min(...figure.wrists.map(({ height }) => height)) <= 25,
  },
];

describe('combat movement', () => {
  it.each(TECHNIQUES)('shows the $move action as $shows', ({ move, role, result, check }) => {
    const shown = figuresAt(role, move, result, ACTION_MS).filter(check);
    expect(shown.length, `action moments of ${move} that show the technique`).toBeGreaterThan(0);
  });

  it.each(TECHNIQUES)('mirrors the $move toward a partner on the left', ({ move, role, result }) => {
    for (const elapsedMs of [450, 1100, 1600]) {
      const action = exchange(role, move, result, elapsedMs);
      const right = combatActorPlace(action, PLACEMENT, 1);
      const left = combatActorPlace(action, PLACEMENT, -1);
      expect(right.pose.turn, `${elapsedMs} ms facing right`).toBe(1);
      expect(left.pose.turn, `${elapsedMs} ms facing left`).toBe(-1);
      expect(left.angle, `${elapsedMs} ms lean`).toBeCloseTo(-right.angle, 5);
      expect(left.pose.arms, `${elapsedMs} ms arms`).toEqual(right.pose.arms);
      expect(left.pose.legs, `${elapsedMs} ms legs`).toEqual(right.pose.legs);
      expect(left.y, `${elapsedMs} ms floor`).toBeCloseTo(right.y, 5);
    }
  });

  it.each([
    { who: 'unanswered defender', role: 'defender', move: undefined, result: 'lost', outcome: 'falls to the back',
      check: (figure: Figure) => figure.head.x - figure.hip.x <= -60 && lying(figure) },
    { who: 'body-lock attacker', role: 'attacker', move: 'body-lock', result: 'lost', outcome: 'falls to the back',
      check: (figure: Figure) => figure.head.x - figure.hip.x <= -60 && lying(figure) },
    { who: 'double-leg attacker', role: 'attacker', move: 'double-leg', result: 'defended', outcome: 'is flattened',
      check: (figure: Figure) => figure.head.x - figure.hip.x >= 60 && lying(figure) },
    { who: 'double-leg attacker', role: 'attacker', move: 'double-leg', result: 'won', outcome: 'follows to a top kneel',
      check: (figure: Figure) => kneeOnMat(figure) && figure.head.height - figure.hip.height >= 80 },
    { who: 'single-leg attacker', role: 'attacker', move: 'single-leg', result: 'draw', outcome: 'holds a collar-tie clinch',
      check: (figure: Figure) => figure.hip.height >= 110 &&
        figure.wrists.some(({ x, height }) => x - figure.shoulder.x >= 30 && height >= figure.shoulder.height - 20) },
  ] as const)('after $result the $who $outcome', ({ role, move, result, check }) => {
    const shown = figuresAt(role, move, result, RECOVERY_MS).filter(check);
    expect(shown.length, 'recovery moments that show the outcome').toBeGreaterThan(0);
  });

  it('faces the nearest fighter on the left', () => {
    expect(combatFacing(500, [450])).toBe(-1);
  });

  it('turns to the nearest of two fighters and turns back when they swap sides', () => {
    expect(combatFacing(500, [470, 560]), 'nearest on the left').toBe(-1);
    expect(combatFacing(500, [530, 440]), 'nearest on the right').toBe(1);
  });

  it('turns only to a fighter within reach and faces right otherwise', () => {
    expect(combatFacing(500, [430]), 'within reach on the left').toBe(-1);
    expect(combatFacing(500, [420]), 'out of reach on the left').toBe(1);
    expect(combatFacing(500, []), 'no fighter').toBe(1);
  });
});

import type * as Phaser from 'phaser';
import { describe, expect, it } from 'vitest';
import { COMBAT_MOVES } from '../combat';
import type { CombatMove, CombatPosition, CombatResult, CombatRole, PublicCombat } from '../meet/gameplay';
import { type CombatBody, type CombatFigure, combatFigures, combatTargetOnSide, drawCombatIcon, type Facing } from './combat-movement';
import type { Point } from './person-limbs';

const SIZE = 400;
const FLOOR_Y = 600;
const LEFT_X = 500;
// two fighters within reach stand this far apart in the window: 69 world units
const GAP = 0.15 * SIZE;
const TOUCH = 0.08 * SIZE;
const END_MS = 1949;

function times(from: number, to: number): readonly number[] {
  return Array.from({ length: Math.floor((to - from) / 25) + 1 }, (_, index) => from + index * 25);
}

const ACTION_MS = times(900, 1325);
const ACTION_AND_RECOVERY_MS = times(900, 1925);
const RECOVERY_MS = times(1350, 1925);
const EVERY_MS = times(0, 1925);

type Side = Readonly<{ role: CombatRole; move?: CombatMove; result?: CombatResult }>;
type Scenario = Readonly<{ name: string; first: Side; second: Side }>;

function exchange({ role, move, result }: Side, elapsedMs: number, id = 1): PublicCombat {
  return {
    id, role, elapsedMs, durationMs: 1950,
    phase: elapsedMs < 900 ? 'windup' : elapsedMs < 1350 ? 'action' : 'recovery',
    ...(move === undefined ? {} : { move }), ...(result === undefined || elapsedMs < 900 ? {} : { result }),
  };
}

// the first fighter starts the exchange; it stands on the left unless the exchange is mirrored
function pair({ first, second }: Scenario, elapsedMs: number, firstOnLeft = true, facings?: readonly [Facing, Facing]): readonly [CombatFigure, CombatFigure] {
  const firstX = firstOnLeft ? LEFT_X : LEFT_X + GAP;
  const secondX = firstOnLeft ? LEFT_X + GAP : LEFT_X;
  const [firstFacing, secondFacing] = facings ?? (firstOnLeft ? [1, -1] : [-1, 1]);
  const figures = combatFigures([
    { combat: exchange(first, elapsedMs), middleX: firstX, floorY: FLOOR_Y, size: SIZE, facing: firstFacing },
    { combat: exchange(second, elapsedMs), middleX: secondX, floorY: FLOOR_Y, size: SIZE, facing: secondFacing },
  ]);
  expect(figures, 'one figure per fighter').toHaveLength(2);
  const [one, two] = figures;
  if (one === undefined || two === undefined) return expect.fail('missing figure');
  return [one, two];
}

function alone(side: Side, elapsedMs: number, facing: Facing): CombatFigure {
  const figures = combatFigures([{ combat: exchange(side, elapsedMs, 9), middleX: LEFT_X, floorY: FLOOR_Y, size: SIZE, facing }]);
  expect(figures, 'one figure for one fighter').toHaveLength(1);
  return figures[0] ?? expect.fail('missing figure');
}

function toSegment(point: Point, [from, to]: readonly [Point, Point]): number {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const length = dx * dx + dy * dy;
  const share = length === 0 ? 0 : Math.max(0, Math.min(1, ((point.x - from.x) * dx + (point.y - from.y) * dy) / length));
  return Math.hypot(point.x - from.x - share * dx, point.y - from.y - share * dy);
}

const onSegment = (point: Point, segment: readonly [Point, Point]) => toSegment(point, segment) <= TOUCH;
const middle = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const above = (point: Point) => FLOOR_Y - point.y;
const thighs = ({ hips, knees }: CombatBody) => [[hips, knees[0]], [hips, knees[1]]] as const;
const legs = ({ hips, knees, feet }: CombatBody) => [0, 1].map((leg) => [[hips, knees[leg] ?? hips], [knees[leg] ?? hips, feet[leg] ?? hips]] as const);
const waist = ({ chest, hips }: CombatBody) => [hips, middle(chest, hips)] as const;
const neck = ({ head, chest }: CombatBody) => [head, chest] as const;
const torso = ({ head, chest, hips }: CombatBody) => [[head, chest], [chest, hips]] as const;

function onLeg(hand: Point, leg: readonly (readonly [Point, Point])[]): boolean {
  return leg.some((segment) => onSegment(hand, segment));
}

function bothThighs(attacker: CombatBody, partner: CombatBody): boolean {
  const [left, right] = thighs(partner);
  const [first, second] = attacker.hands;
  return (onSegment(first, left) && onSegment(second, right)) || (onSegment(first, right) && onSegment(second, left));
}

function oneLegLifted(attacker: CombatBody, partner: CombatBody): boolean {
  return legs(partner).some((leg, index) => attacker.hands.every((hand) => onLeg(hand, leg)) && above(partner.feet[index] ?? partner.hips) >= 0.05 * SIZE);
}

function bothAtWaist(attacker: CombatBody, partner: CombatBody): boolean {
  return attacker.hands.every((hand) => onSegment(hand, waist(partner)));
}

function freeOfLegs(attacker: CombatBody, partner: CombatBody): boolean {
  return attacker.hands.every((hand) => legs(partner).every((leg) => leg.every((segment) => toSegment(hand, segment) > 2 * TOUCH)));
}

const lying = (body: CombatBody) => above(body.head) <= 0.25 * SIZE && above(body.hips) <= 0.2 * SIZE;

function onTop(winner: CombatBody, loser: CombatBody): boolean {
  const xs = [loser.head.x, loser.hips.x, ...loser.feet.map(({ x }) => x)];
  return lying(loser) && winner.hips.y < loser.hips.y - 0.05 * SIZE &&
    winner.hips.x >= Math.min(...xs) - TOUCH && winner.hips.x <= Math.max(...xs) + TOUCH;
}

function standing(body: CombatBody, middleX: number): boolean {
  return body.feet.every((foot) => above(foot) <= 0.12 * SIZE) && above(body.head) >= 0.6 * SIZE &&
    body.head.y < body.chest.y && body.chest.y < body.hips.y && body.knees.every((knee) => body.hips.y < knee.y) &&
    Math.abs(body.hips.x - middleX) <= 0.05 * SIZE;
}

function points(body: CombatBody): readonly Point[] {
  return [body.head, body.chest, body.hips, ...body.hands, ...body.knees, ...body.feet];
}

function expectMirror(left: CombatFigure, right: CombatFigure, axis: number, where: string): void {
  expect(left.pose.turn, `${where}: turn`).toBe(-right.pose.turn);
  expect(left.angle, `${where}: lean`).toBeCloseTo(-right.angle, 5);
  expect(left.y, `${where}: height`).toBeCloseTo(right.y, 5);
  points(left.body).forEach((point, index) => {
    const mirrored = points(right.body)[index] ?? expect.fail(`${where}: missing point ${index}`);
    expect(point.x, `${where}: point ${index} x`).toBeCloseTo(2 * axis - mirrored.x, 5);
    expect(point.y, `${where}: point ${index} y`).toBeCloseTo(mirrored.y, 5);
  });
}

const ATTACKER_WINS = { role: 'attacker', result: 'won' } as const;
const UNANSWERED = { role: 'defender', result: 'lost' } as const;

const SCENARIOS: readonly Scenario[] = [
  { name: 'unanswered double-leg', first: { ...ATTACKER_WINS, move: 'double-leg' }, second: UNANSWERED },
  { name: 'unanswered single-leg', first: { ...ATTACKER_WINS, move: 'single-leg' }, second: UNANSWERED },
  { name: 'unanswered body-lock', first: { ...ATTACKER_WINS, move: 'body-lock' }, second: UNANSWERED },
  { name: 'double-leg against a sprawl', first: { role: 'attacker', move: 'double-leg', result: 'defended' }, second: { role: 'defender', move: 'sprawl', result: 'defended' } },
  { name: 'single-leg against a hip escape', first: { role: 'attacker', move: 'single-leg', result: 'defended' }, second: { role: 'defender', move: 'hip-escape', result: 'defended' } },
  { name: 'body-lock against a frame', first: { role: 'attacker', move: 'body-lock', result: 'defended' }, second: { role: 'defender', move: 'frame', result: 'defended' } },
  { name: 'double-leg against a frame', first: { role: 'attacker', move: 'double-leg', result: 'escaped' }, second: { role: 'defender', move: 'frame', result: 'escaped' } },
  { name: 'two single-legs at once', first: { role: 'attacker', move: 'single-leg', result: 'draw' }, second: { role: 'attacker', move: 'single-leg', result: 'draw' } },
  { name: 'double-leg against a body-lock at once', first: { ...ATTACKER_WINS, move: 'double-leg' }, second: { role: 'attacker', move: 'body-lock', result: 'lost' } },
];

function scenario(name: string): Scenario {
  return SCENARIOS.find((each) => each.name === name) ?? expect.fail(`no scenario ${name}`);
}

function someMoment(name: string, moments: readonly number[], check: (first: CombatBody, second: CombatBody) => boolean): boolean {
  return moments.some((elapsedMs) => {
    const [first, second] = pair(scenario(name), elapsedMs);
    return check(first.body, second.body);
  });
}

describe('combat target side', () => {
  it('takes the nearest partner within reach on the facing side', () => {
    expect(combatTargetOnSide(500, 1, [{ id: 7, x: 560 }, { id: 8, x: 530 }]), 'facing right').toBe(8);
    expect(combatTargetOnSide(500, -1, [{ id: 7, x: 440 }, { id: 8, x: 470 }]), 'facing left').toBe(8);
  });

  it('never takes a partner behind, even the nearest one, until the character turns', () => {
    const peers = [{ id: 7, x: 480 }, { id: 8, x: 560 }];
    expect(combatTargetOnSide(500, 1, peers), 'facing right past the nearer partner behind').toBe(8);
    expect(combatTargetOnSide(500, -1, peers), 'after a turn to the left').toBe(7);
    expect(combatTargetOnSide(500, 1, [{ id: 7, x: 480 }]), 'only a partner behind').toBeUndefined();
  });

  it('takes a partner at the same place on either side and none beyond reach', () => {
    expect(combatTargetOnSide(500, 1, [{ id: 9, x: 500 }]), 'same place, facing right').toBe(9);
    expect(combatTargetOnSide(500, -1, [{ id: 9, x: 500 }]), 'same place, facing left').toBe(9);
    expect(combatTargetOnSide(500, 1, [{ id: 11, x: 649 }]), 'just within reach').toBe(11);
    expect(combatTargetOnSide(500, 1, [{ id: 10, x: 651 }]), 'just beyond reach').toBeUndefined();
  });

  it('takes a partner chest to chest or one short step ahead on the facing side', () => {
    expect(combatTargetOnSide(500, 1, [{ id: 7, x: 620 }]), 'chest to chest, facing right').toBe(7);
    expect(combatTargetOnSide(500, -1, [{ id: 7, x: 380 }]), 'chest to chest, facing left').toBe(7);
    expect(combatTargetOnSide(500, 1, [{ id: 8, x: 645 }]), 'one short step, facing right').toBe(8);
    expect(combatTargetOnSide(500, -1, [{ id: 8, x: 355 }]), 'one short step, facing left').toBe(8);
  });

  it('never takes a partner chest to chest behind, only the one ahead', () => {
    const peers = [{ id: 7, x: 390 }, { id: 8, x: 620 }];
    expect(combatTargetOnSide(500, 1, peers), 'facing right past the nearer partner behind').toBe(8);
    expect(combatTargetOnSide(500, -1, peers), 'after a turn to the left').toBe(7);
    expect(combatTargetOnSide(500, 1, [{ id: 7, x: 390 }]), 'only a partner behind').toBeUndefined();
  });
});

describe('combat pair', () => {
  it.each([
    { side: 'left', firstOnLeft: true },
    { side: 'right', firstOnLeft: false },
  ])('turns both fighters of one exchange toward each other with the attacker on the $side', ({ firstOnLeft }) => {
    for (const elapsedMs of [300, 1100, 1700]) {
      const [attacker, defender] = pair(scenario('unanswered double-leg'), elapsedMs, firstOnLeft, [1, 1]);
      expect(attacker.pose.turn, `${elapsedMs} ms attacker`).toBe(firstOnLeft ? 1 : -1);
      expect(defender.pose.turn, `${elapsedMs} ms defender`).toBe(firstOnLeft ? -1 : 1);
    }
  });

  it.each([
    { move: 'double-leg', grip: 'both thighs', side: 'left', firstOnLeft: true },
    { move: 'double-leg', grip: 'both thighs', side: 'right', firstOnLeft: false },
    { move: 'single-leg', grip: 'one leg that it lifts', side: 'left', firstOnLeft: true },
    { move: 'single-leg', grip: 'one leg that it lifts', side: 'right', firstOnLeft: false },
    { move: 'body-lock', grip: 'the waist', side: 'left', firstOnLeft: true },
    { move: 'body-lock', grip: 'the waist', side: 'right', firstOnLeft: false },
  ] as const)('puts the hands of the $move on $grip of the partner with the attacker on the $side', ({ move, firstOnLeft }) => {
    const grips = { 'double-leg': bothThighs, 'single-leg': oneLegLifted, 'body-lock': bothAtWaist } as const;
    const moments = move === 'single-leg' ? ACTION_AND_RECOVERY_MS : ACTION_MS;
    const gripped = moments.filter((elapsedMs) => {
      const [attacker, partner] = pair(scenario(`unanswered ${move}`), elapsedMs, firstOnLeft);
      return grips[move](attacker.body, partner.body);
    });
    expect(gripped.length, 'moments when the hands hold the grip points').toBeGreaterThan(0);
  });

  it.each([
    { name: 'unanswered double-leg', reaction: 'falls to its back under the attacker' },
    { name: 'unanswered single-leg', reaction: 'falls to its back under the attacker' },
    { name: 'unanswered body-lock', reaction: 'falls to its back under the attacker' },
    { name: 'double-leg against a sprawl', reaction: 'flattens the shooter under its chest' },
    { name: 'single-leg against a hip escape', reaction: 'frees the held leg' },
    { name: 'body-lock against a frame', reaction: 'frames the chest of the attacker away' },
    { name: 'double-leg against a frame', reaction: 'breaks the grip' },
    { name: 'two single-legs at once', reaction: 'holds a collar-tie clinch' },
    { name: 'double-leg against a body-lock at once', reaction: 'falls to its back under the winner' },
  ])('in the $name the partner $reaction', ({ name }) => {
    const checks: Readonly<Record<string, () => boolean>> = {
      'unanswered double-leg': () => someMoment(name, RECOVERY_MS, (attacker, partner) => onTop(attacker, partner)),
      'unanswered single-leg': () => someMoment(name, RECOVERY_MS, (attacker, partner) => onTop(attacker, partner)),
      'unanswered body-lock': () => someMoment(name, RECOVERY_MS, (attacker, partner) => onTop(attacker, partner)),
      'double-leg against a sprawl': () => someMoment(name, ACTION_AND_RECOVERY_MS, (shooter, sprawl) => lying(shooter) &&
        sprawl.chest.y < shooter.chest.y && sprawl.chest.x >= Math.min(shooter.hips.x, shooter.head.x) - TOUCH &&
        sprawl.chest.x <= Math.max(shooter.hips.x, shooter.head.x) + TOUCH),
      'single-leg against a hip escape': () => {
        const held = ACTION_MS.find((elapsedMs) => {
          const [attacker, partner] = pair(scenario(name), elapsedMs);
          return legs(partner.body).some((leg) => attacker.body.hands.every((hand) => onLeg(hand, leg)));
        });
        return held !== undefined && someMoment(name, ACTION_AND_RECOVERY_MS.filter((elapsedMs) => elapsedMs > held), freeOfLegs);
      },
      'body-lock against a frame': () => someMoment(name, ACTION_MS, (attacker, framer) =>
        framer.hands.every((hand) => torso(attacker).some((segment) => onSegment(hand, segment)))),
      'double-leg against a frame': () => {
        const held = ACTION_MS.find((elapsedMs) => {
          const [attacker, partner] = pair(scenario(name), elapsedMs);
          return bothThighs(attacker.body, partner.body);
        });
        return held !== undefined && someMoment(name, ACTION_AND_RECOVERY_MS.filter((elapsedMs) => elapsedMs > held), freeOfLegs);
      },
      'two single-legs at once': () => someMoment(name, RECOVERY_MS, (first, second) =>
        first.hands.some((hand) => onSegment(hand, neck(second))) && second.hands.some((hand) => onSegment(hand, neck(first)))),
      'double-leg against a body-lock at once': () => someMoment(name, ACTION_MS, bothThighs) &&
        someMoment(name, RECOVERY_MS, (winner, loser) => onTop(winner, loser)),
    };
    const check = checks[name] ?? expect.fail(`no check for ${name}`);
    expect(check(), `the partner's reaction in the ${name}`).toBe(true);
  });

  it('mirrors every exchange when the fighters swap sides and brings the attacker to its partner', () => {
    const axis = LEFT_X + GAP / 2;
    for (const each of SCENARIOS) {
      for (const elapsedMs of EVERY_MS) {
        const [rightFirst, rightSecond] = pair(each, elapsedMs, true);
        const [leftFirst, leftSecond] = pair(each, elapsedMs, false);
        expectMirror(leftFirst, rightFirst, axis, `${each.name} ${elapsedMs} ms first`);
        expectMirror(leftSecond, rightSecond, axis, `${each.name} ${elapsedMs} ms second`);
      }
      const reached = ACTION_MS.some((elapsedMs) => {
        const [first] = pair(each, elapsedMs, true);
        return first.body.hands.every((hand) => hand.x - first.body.chest.x >= 0.05 * SIZE);
      });
      expect(reached, `${each.name}: the hands of the first fighter go toward the partner`).toBe(true);
    }
  });

  it('ends every exchange with both fighters standing at their own places', () => {
    for (const each of SCENARIOS.filter(({ first }) => first.result !== 'won')) {
      for (const firstOnLeft of [true, false]) {
        const [first, second] = pair(each, END_MS, firstOnLeft);
        const firstX = firstOnLeft ? LEFT_X : LEFT_X + GAP;
        const secondX = firstOnLeft ? LEFT_X + GAP : LEFT_X;
        expect(standing(first.body, firstX), `${each.name}, first on the ${firstOnLeft ? 'left' : 'right'}: first stands`).toBe(true);
        expect(standing(second.body, secondX), `${each.name}, first on the ${firstOnLeft ? 'left' : 'right'}: second stands`).toBe(true);
      }
    }
  });
});

describe('combat move alone', () => {
  const ahead = (body: CombatBody, point: Point, facing: Facing) => facing * (point.x - body.chest.x);
  const kneeOnMat = (body: CombatBody) => Math.min(...body.knees.map(above)) <= 0.075 * SIZE;
  const handsTogether = ({ hands: [first, second] }: CombatBody) => Math.hypot(first.x - second.x, first.y - second.y) <= 0.075 * SIZE;
  const KEY_POSES: Readonly<Record<'double-leg' | 'single-leg' | 'body-lock' | 'sprawl' | 'frame' | 'hip-escape', (body: CombatBody, facing: Facing) => boolean>> = {
    'double-leg': (body, facing) => kneeOnMat(body) && body.hands.every((hand) => ahead(body, hand, facing) >= 0.05 * SIZE && hand.y > body.chest.y - 0.05 * SIZE),
    'single-leg': (body, facing) => kneeOnMat(body) && handsTogether(body) && body.hands.every((hand) => ahead(body, hand, facing) >= 0.05 * SIZE),
    'body-lock': (body, facing) => handsTogether(body) && body.hands.every((hand) => ahead(body, hand, facing) >= 0.05 * SIZE &&
      hand.y >= body.chest.y - 0.05 * SIZE && hand.y <= body.hips.y + 0.05 * SIZE),
    sprawl: (body, facing) => facing * (body.head.x - body.hips.x) >= 0.15 * SIZE && above(body.head) - above(body.hips) <= 0.15 * SIZE &&
      body.feet.every((foot) => facing * (foot.x - body.hips.x) <= -0.075 * SIZE),
    frame: (body, facing) => body.hands.every((hand) => ahead(body, hand, facing) >= 0.075 * SIZE && Math.abs(hand.y - body.chest.y) <= 0.15 * SIZE),
    'hip-escape': (body, facing) => above(body.hips) <= 0.15 * SIZE && Math.min(...body.hands.map(above)) <= 0.0625 * SIZE &&
      facing * (body.hips.x - LEFT_X) <= -0.05 * SIZE,
  };

  it.each([
    { move: 'double-leg', poses: 'a deep shot with both hands low' },
    { move: 'single-leg', poses: 'a knee down with both hands on one leg' },
    { move: 'body-lock', poses: 'hands locked at the waist' },
    { move: 'sprawl', poses: 'the chest down and the legs back' },
    { move: 'frame', poses: 'forearms out at chest height' },
    { move: 'hip-escape', poses: 'one hand posted and the hips slid away' },
  ] as const)('shows the $move alone as $poses toward the facing side, and the left one mirrors the right one', ({ move }) => {
    const side: Side = { role: 'attacker', move, result: 'practice' };
    const shown = ACTION_MS.filter((elapsedMs) => KEY_POSES[move](alone(side, elapsedMs, 1).body, 1));
    expect(shown.length, `action moments of the ${move} that show its key pose`).toBeGreaterThan(0);
    for (const elapsedMs of EVERY_MS) {
      const right = alone(side, elapsedMs, 1);
      const left = alone(side, elapsedMs, -1);
      expect(right.pose.turn, `${elapsedMs} ms facing right`).toBe(1);
      expectMirror(left, right, LEFT_X, `${move} ${elapsedMs} ms`);
    }
  });
});

describe('combat positions', () => {
  const POSITIONS = ['down', 'guard', 'side-control', 'mount'] as const;

  function held(position: CombatPosition, topOnLeft: boolean, fighters?: Readonly<{ top?: PublicCombat; bottom?: PublicCombat }>): readonly [CombatFigure, CombatFigure] {
    const topX = topOnLeft ? LEFT_X : LEFT_X + GAP;
    const bottomX = topOnLeft ? LEFT_X + GAP : LEFT_X;
    const figures = combatFigures([
      { middleX: topX, floorY: FLOOR_Y, size: SIZE, facing: topOnLeft ? 1 : -1, hold: { id: 41, position, top: true },
        ...(fighters?.top === undefined ? {} : { combat: fighters.top }) },
      { middleX: bottomX, floorY: FLOOR_Y, size: SIZE, facing: topOnLeft ? -1 : 1, hold: { id: 41, position, top: false },
        ...(fighters?.bottom === undefined ? {} : { combat: fighters.bottom }) },
    ]);
    const [top, bottom] = figures;
    if (top === undefined || bottom === undefined) return expect.fail('missing figure');
    return [top, bottom];
  }

  it('draws the pair of every position together between exchanges, the top fighter over the one on its back, on both sides', () => {
    for (const position of POSITIONS) {
      for (const topOnLeft of [true, false]) {
        const [top, bottom] = held(position, topOnLeft);
        expect(onTop(top.body, bottom.body), `${position}, top on the ${topOnLeft ? 'left' : 'right'}`).toBe(true);
      }
    }
  });

  it('ends an exchange that opens or keeps a position in the picture of that position', () => {
    const won = (move: CombatMove): Side => ({ role: 'attacker', move, result: 'won' });
    for (const [name, check] of [
      ['an unanswered standing double-leg ends in opponent down', () => {
        const [attacker, partner] = pair(scenario('unanswered double-leg'), END_MS);
        return onTop(attacker.body, partner.body);
      }],
      ['an unanswered knee-cut pass from opponent down ends in side control', () => {
        const [top, bottom] = held('down', true, { top: exchange(won('knee-cut'), END_MS), bottom: exchange(UNANSWERED, END_MS) });
        return onTop(top.body, bottom.body);
      }],
      ['an unanswered scissor sweep from the bottom of guard ends with the sweeper on top in mount', () => {
        const [top, bottom] = held('guard', true, { top: exchange(UNANSWERED, END_MS), bottom: exchange(won('scissor-sweep'), END_MS) });
        return onTop(bottom.body, top.body);
      }],
      ['a bridge against a cross-collar choke in mount ends with the defender on top in guard', () => {
        const [top, bottom] = held('mount', true, {
          top: exchange({ role: 'attacker', move: 'collar-choke', result: 'defended' }, END_MS),
          bottom: exchange({ role: 'defender', move: 'bridge', result: 'defended' }, END_MS),
        });
        return onTop(bottom.body, top.body);
      }],
    ] as const) {
      expect(check(), name).toBe(true);
    }
  });
});

describe('combat move icons', () => {
  function drawn(move: CombatMove): string {
    const calls: string[] = [];
    const graphics: Phaser.GameObjects.Graphics = new Proxy({} as Phaser.GameObjects.Graphics, {
      get: (_target, name) => (...args: unknown[]) => { calls.push(`${String(name)}(${args.join(',')})`); return graphics; },
    });
    drawCombatIcon(graphics, move);
    return calls.join(';');
  }

  it('gives every move its own picture', () => {
    const pictures = COMBAT_MOVES.map(drawn);
    expect(new Set(pictures).size, 'distinct pictures').toBe(COMBAT_MOVES.length);
  });
});

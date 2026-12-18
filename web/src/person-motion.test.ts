import { describe, expect, it } from 'vitest';
import { type Gender } from './character';
import { AT_REST, heightAboveFloor, type LimbPair, type LimbPose, moveOn, type PersonGait, personGait, type PersonMotion, personPose, type PersonPose, RUN_SPEED_MULTIPLIER, runningGait, startJump, type WalkDirection } from './person-motion';

describe('person-motion', () => {
const FRAME_MS = 16;
// longer than any jump and than several steps
const LONG_MS = 4_000;
const ADULT_AGE = 30;
// level with the shoulder
const SHOULDER_ANGLE = 90;

const HANGING: LimbPose = { upper: 0, lower: 0 };
const STANDING: PersonPose = { turn: 0, moving: false, arms: { left: HANGING, right: HANGING }, legs: { left: HANGING, right: HANGING } };

function motions(from: PersonMotion, gait: PersonGait, direction: WalkDirection): readonly PersonMotion[] {
  const all: PersonMotion[] = [];
  let motion = from;
  for (let passed = 0; passed < LONG_MS; passed += FRAME_MS) {
    motion = moveOn(motion, { direction, deltaMs: FRAME_MS, gait });
    all.push(motion);
  }
  return all;
}

function largest<T>(items: readonly T[], value: (item: T) => number): T {
  return items.reduce((best, item) => (value(item) > value(best) ? item : best));
}

function walkPoses(gender: Gender, age: number, direction: WalkDirection): readonly PersonPose[] {
  const gait = personGait(gender, age);
  return motions(AT_REST, gait, direction).map((motion) => personPose(motion, gait));
}

function legSwing(gender: Gender, age: number): number {
  return Math.max(...walkPoses(gender, age, 1).map(({ legs }) => legs.right.upper));
}

function bend({ upper, lower }: LimbPose): number {
  return Math.abs(upper - lower);
}

function expectJumpPose({ arms, legs }: PersonPose, label: string): void {
  const sides = ['left', 'right'] as const satisfies readonly (keyof LimbPair)[];
  for (const side of sides) {
    expect(arms[side].upper, `${label}: ${side} arm is up`).toBeGreaterThan(SHOULDER_ANGLE);
    expect(bend(legs[side]), `${label}: ${side} knee bends`).toBeGreaterThan(10);
  }
}

describe('personPose', () => {
  it('swings the legs in turns in a walk, and each arm against the leg of its side (AC1)', () => {
    for (const direction of [1, -1] as const) {
      const poses = walkPoses('boy', ADULT_AGE, direction);
      for (const [side, other] of [
        ['left', 'right'],
        ['right', 'left'],
      ] as const) {
        const { legs, arms, moving } = largest(poses, (pose) => pose.legs[side].upper);
        const label = `walk ${direction}, ${side} leg in front`;

        expect(legs[side].upper, label).toBeGreaterThan(10);
        expect(legs[other].upper, `${label}: the other leg is behind`).toBeLessThan(-10);
        expect(arms[side].upper, `${label}: its arm is behind`).toBeLessThan(0);
        expect(arms[other].upper, `${label}: the other arm is in front`).toBeGreaterThan(0);
        expect(moving, `${label}: it moves`).toBe(true);
      }
    }
  });

  it('swings the legs of a child of 3 and of a grandmother too, less than of a grown-up (AC1)', () => {
    for (const [gender, age] of [
      ['boy', 3],
      ['girl', 50],
    ] as const) {
      expect(legSwing(gender, age), `${gender} of ${age}`).toBeGreaterThan(2);
      expect(legSwing(gender, age), `${gender} of ${age} against ${ADULT_AGE}`).toBeLessThan(legSwing(gender, ADULT_AGE));
    }
  });

  it('turns at the first frame to the side of the walk, and faces the player at the first frame of a stop (AC2)', () => {
    const gait = personGait('girl', ADULT_AGE);
    let motion = AT_REST;
    for (const direction of [1, -1, 1] as const) {
      motion = moveOn(motion, { direction, deltaMs: FRAME_MS, gait });

      expect(personPose(motion, gait).turn, `walk ${direction}`).toBe(direction);
    }

    expect(personPose(moveOn(motion, { direction: 0, deltaMs: FRAME_MS, gait }), gait), 'after a stop').toEqual(STANDING);
  });

  it('turns also in the air, and faces the player after the landing (AC2)', () => {
    const gait = personGait('girl', ADULT_AGE);
    let motion = startJump(AT_REST);
    for (const direction of [1, -1] as const) {
      motion = moveOn(motion, { direction, deltaMs: FRAME_MS, gait });

      expect(heightAboveFloor(motion, gait), 'in the air').toBeGreaterThan(0);
      expect(personPose(motion, gait).turn, `walk ${direction} in the air`).toBe(direction);
    }

    expect(personPose(moveOn(motion, { direction: 0, deltaMs: LONG_MS, gait }), gait), 'after the landing').toEqual(STANDING);
  });

  it('lifts the arms and bends the legs in a jump on the spot, and stands as before after it (AC3)', () => {
    const gait = personGait('boy', ADULT_AGE);
    const jump = motions(startJump(AT_REST), gait, 0);
    const top = personPose(
      largest(jump, (motion) => heightAboveFloor(motion, gait)),
      gait,
    );

    expectJumpPose(top, 'top of the jump');
    expect(top.turn, 'it faces the player').toBe(0);
    expect(top.moving, 'it moves').toBe(true);
    expect(jump.map((motion) => personPose(motion, gait)).at(-1), 'after the landing').toEqual(STANDING);
  });

  it('jumps the same way in a walk at every age, walks on after the landing, and stands after one slow frame (AC3)', () => {
    for (const [gender, age] of [
      ['boy', 3],
      ['boy', ADULT_AGE],
      ['girl', 50],
    ] as const) {
      const label = `${gender} of ${age}`;
      const gait = personGait(gender, age);
      const jump = motions(startJump(AT_REST), gait, 1);
      const top = largest(jump, (motion) => heightAboveFloor(motion, gait));
      const landed = personPose(jump.at(-1) ?? AT_REST, gait);

      expectJumpPose(personPose(top, gait), label);
      expect(personPose(top, gait).turn, `${label}: turned in the air`).toBe(1);
      expect(landed.turn, `${label}: it walks on`).toBe(1);
      expect(Math.max(landed.arms.left.upper, landed.arms.right.upper), `${label}: arms down`).toBeLessThan(SHOULDER_ANGLE);
      expect(personPose(moveOn(top, { direction: 0, deltaMs: LONG_MS, gait }), gait), `${label}: after a slow frame`).toEqual(STANDING);
    }
  });
});

describe('runningGait (7x run mode)', () => {
  it.each<{ gender: Gender; age: number; speedShare: number; jumpShare: number }>([
    { gender: 'girl', age: 30, speedShare: 1.15, jumpShare: 0.8 },
    { gender: 'boy', age: 30, speedShare: 1, jumpShare: 1 },
    { gender: 'boy', age: 8, speedShare: 2 / 3, jumpShare: 2 / 3 },
    { gender: 'boy', age: 3, speedShare: 0.5, jumpShare: 0.5 },
    { gender: 'girl', age: 50, speedShare: 1.15 * 0.25, jumpShare: 0.8 * 0.25 },
  ])('scales walkSpeed and stepping cadence by 7x for $gender age $age without changing jump arc', ({ gender, age, speedShare, jumpShare }) => {
    expect(RUN_SPEED_MULTIPLIER).toBe(7);
    const walk = personGait(gender, age);
    const run = runningGait(walk);
    const expectedWalkSpeed = 240 * speedShare;
    const expectedJumpHeight = 120 * jumpShare;
    const expectedJumpMs = 60 * Math.sqrt(expectedJumpHeight);

    expect(walk.walkSpeed).toBeCloseTo(expectedWalkSpeed, 6);
    expect(walk.jumpHeight).toBeCloseTo(expectedJumpHeight, 6);
    expect(walk.jumpMs).toBeCloseTo(expectedJumpMs, 6);
    expect(run.walkSpeed).toBeCloseTo(expectedWalkSpeed * 7, 6);
    expect(run.stepMs).toBeCloseTo(walk.stepMs / 7, 6);
    expect(run.jumpHeight).toBe(walk.jumpHeight);
    expect(run.jumpMs).toBe(walk.jumpMs);
    expect(run.stepSwing).toBe(walk.stepSwing);

    const walkStep = moveOn(AT_REST, { direction: 1, deltaMs: walk.stepMs * 0.35, gait: walk });
    const runStep = moveOn(AT_REST, { direction: 1, deltaMs: run.stepMs * 0.35, gait: run });
    expect(runStep.offset).toBeCloseTo(walkStep.offset, 6);
    const walkPose = personPose(walkStep, walk);
    const runPose = personPose(runStep, run);
    expect(runPose.turn).toBe(walkPose.turn);
    expect(runPose.moving).toBe(walkPose.moving);
    expect(runPose.legs.left.upper).toBeCloseTo(walkPose.legs.left.upper, 6);
    expect(runPose.legs.right.upper).toBeCloseTo(walkPose.legs.right.upper, 6);
    expect(runPose.arms.left.upper).toBeCloseTo(walkPose.arms.left.upper, 6);
    expect(runPose.arms.right.upper).toBeCloseTo(walkPose.arms.right.upper, 6);

    const walkMid = moveOn(startJump(AT_REST), { direction: 0, deltaMs: walk.jumpMs / 2, gait: walk });
    const runMid = moveOn(startJump(AT_REST), { direction: 0, deltaMs: run.jumpMs / 2, gait: run });
    expect(heightAboveFloor(runMid, run)).toBeCloseTo(heightAboveFloor(walkMid, walk), 6);
    expect(moveOn(startJump(AT_REST), { direction: 1, deltaMs: walk.jumpMs, gait: run }).jumpedMs).toBeUndefined();
  });
});
});

import type * as Phaser from 'phaser';

import type { Gender } from '../character';
import type { Outfit } from '../clothing';
import { mixColors } from '../character-look';
import { type LimbPose, PERSON_FRAME, type PersonPose, radians, SHIN, THIGH } from '../person-motion';

export type Point = { readonly x: number; readonly y: number };

// a round end of a drawing
export type RoundPoint = Point & { readonly radius: number };

// the joint at the body, the knee or elbow, and the ankle or wrist
type Joints = readonly [Point, Point, Point];

// 1 to the right of the window, -1 to the left
type Side = -1 | 1;

type HomeColors = { readonly skin: number; readonly sleeve: number; readonly trousers: number };

type LimbClothes = HomeColors & {
  readonly sleeveOutline: number;
  readonly trousersOutline: number;
  readonly longClothes: boolean;
};

export const MIDDLE_X = PERSON_FRAME / 2;
export const SOLE_Y = 387;
export const SHOULDER_Y = 154;
// from the middle of a person who faces the player; turned aside, all joints are in the middle
const SHOULDER_X = 46;
const HIP_X = 23;
const HIP_Y = 250;
export const UPPER_ARM = 64;
export const FOREARM = 52;
const SOLE_UNDER_ANKLE = SOLE_Y - HIP_Y - THIGH - SHIN;

const ARM_WIDTH = 22;
export const HAND_RADIUS = 13;
// of the upper arm
const SLEEVE_SHARE = 0.55;
// of the forearm
const KIMONO_SLEEVE_SHARE = 0.6;
const SLEEVE_WIDTH = 30;
// of the shin
const TROUSERS_SHARE = 0.75;
const KIMONO_TROUSERS_SHARE = 0.85;
const TROUSERS_WIDTH = 38;
const OUTLINE = 4;
const FOOT_WIDTH = 50;
const FOOT_HEIGHT = 18;
const TOES = 12;
// of a straight leg of a person turned to the right
export const TOE_TIP: Point = { x: MIDDLE_X + TOES + FOOT_WIDTH / 2, y: SOLE_Y - FOOT_HEIGHT / 2 };
// the hand on the right of the window of a standing person, as its picture shows it
const STANDING_HANDS: Readonly<Record<Gender, Point>> = { girl: { x: 288, y: 272 }, boy: { x: 266, y: 258 } };
// the head, the shoulders and the hips of a person turned to the right
const TURNED_BODY: readonly RoundPoint[] = [
  { x: 203, y: 88, radius: 46 },
  { x: 170, y: 152, radius: 20 },
  { x: 230, y: 152, radius: 20 },
  { x: 170, y: 250, radius: 20 },
  { x: 232, y: 250, radius: 20 },
];
const LAP: Point = { x: MIDDLE_X, y: 250 };
const SHADOW_Y = 384;
const SHADOW_WIDTH = 230;
const SHADOW_HEIGHT = 18;
const SHADOW_COLOR = 0x000000;
const SHADOW_ALPHA = 0.3;

const SLEEVE_OUTLINE = 0xbdbdbd;
const TROUSERS_OUTLINE = 0x1f4e8c;
// how much darker than the kimono
const KIMONO_OUTLINE_SHADE = 0.26;
const KIMONO_FAR_SHADE = 0.15;

const NEAR_COLORS: Readonly<Record<Gender, HomeColors>> = {
  girl: { skin: 0xe0b48a, sleeve: 0xffffff, trousers: 0x2f6fbf },
  boy: { skin: 0xd9a47a, sleeve: 0xffffff, trousers: 0x2f6fbf },
};
// the arm and the leg behind a turned body are darker
const FAR_COLORS: Readonly<Record<Gender, HomeColors>> = {
  girl: { skin: 0xc99b70, sleeve: 0xe4e4e4, trousers: 0x285fa4 },
  boy: { skin: 0xc08d66, sleeve: 0xe4e4e4, trousers: 0x285fa4 },
};

export type LimbDrawing = {
  readonly behind: Phaser.GameObjects.Graphics;
  readonly inFront: Phaser.GameObjects.Graphics;
};

export type LimbParams = {
  readonly gender: Gender;
  readonly pose: PersonPose;
  readonly kimonoColor: number | undefined;
  readonly outfit?: Outfit;
  // how far the frame of the person is above the floor, in its own units, and the part of it that a step lifts
  readonly height: number;
  readonly stepLift: number;
  // 0 on the floor, 1 at the top of a jump
  readonly jumpPoseShare: number;
  // a lying one has no shadow
  readonly isLying: boolean;
};

function limbClothes(home: HomeColors, kimonoColor: number | undefined, outfit?: Outfit): LimbClothes {
  if (outfit === 'schoolUniform') {
    return { skin: home.skin, sleeve: 0x243b60, trousers: 0x303743, sleeveOutline: 0x14253e, trousersOutline: 0x182333, longClothes: true };
  }
  if (kimonoColor === undefined) {
    return { ...home, sleeveOutline: SLEEVE_OUTLINE, trousersOutline: TROUSERS_OUTLINE, longClothes: false };
  }
  const outline = mixColors(kimonoColor, SHADOW_COLOR, KIMONO_OUTLINE_SHADE);
  return { skin: home.skin, sleeve: kimonoColor, trousers: kimonoColor, sleeveOutline: outline, trousersOutline: outline, longClothes: true };
}

function toward({ x, y }: Point, angle: number, length: number, side: Side): Point {
  return { x: x + side * length * Math.sin(radians(angle)), y: y + length * Math.cos(radians(angle)) };
}

function between(from: Point, to: Point, share: number): Point {
  return { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share };
}

function joints(start: Point, { upper, lower }: LimbPose, side: Side, lengths: readonly [number, number]): Joints {
  const middle = toward(start, upper, lengths[0], side);
  return [start, middle, toward(middle, lower, lengths[1], side)];
}

function armJoints(x: number, limb: LimbPose, side: Side): Joints {
  return joints({ x, y: SHOULDER_Y }, limb, side, [UPPER_ARM, FOREARM]);
}

// of a person turned to the right: the circles that hold its head, trunk, arms and legs
export function turnedOutline({ arms, legs }: PersonPose): readonly RoundPoint[] {
  return [
    ...TURNED_BODY,
    ...[arms.left, arms.right].flatMap((limb) => {
      const [, elbow, wrist] = armJoints(MIDDLE_X, limb, 1);
      return [
        { ...elbow, radius: SLEEVE_WIDTH / 2 + OUTLINE },
        { ...wrist, radius: HAND_RADIUS },
      ];
    }),
    ...[legs.left, legs.right].flatMap((limb) => {
      const [, knee, ankle] = joints({ x: MIDDLE_X, y: HIP_Y }, limb, 1, [THIGH, SHIN]);
      const radius = FOOT_HEIGHT / 2;
      const foot = { x: ankle.x + TOES, y: ankle.y + SOLE_UNDER_ANKLE - radius, radius };
      const reach = FOOT_WIDTH / 2 - radius;
      return [
        { ...knee, radius: TROUSERS_WIDTH / 2 + OUTLINE },
        { ...foot, x: foot.x - reach },
        { ...foot, x: foot.x + reach },
      ];
    }),
  ];
}

export type TurnedBody = Readonly<{
  head: Point; chest: Point; hips: Point;
  hands: readonly [Point, Point]; knees: readonly [Point, Point]; feet: readonly [Point, Point];
}>;

// of a person turned to the right, in its frame, near limbs first: the right arm and leg are near
export function turnedBody({ arms, legs }: Pick<PersonPose, 'arms' | 'legs'>): TurnedBody {
  const [head] = TURNED_BODY;
  const leg = (limb: LimbPose): readonly [Point, Point] => {
    const [, knee, ankle] = joints({ x: MIDDLE_X, y: HIP_Y }, limb, 1, [THIGH, SHIN]);
    return [knee, { x: ankle.x + TOES, y: ankle.y + SOLE_UNDER_ANKLE - FOOT_HEIGHT / 2 }];
  };
  const [nearKnee, nearFoot] = leg(legs.right);
  const [farKnee, farFoot] = leg(legs.left);
  return {
    head: { x: head?.x ?? MIDDLE_X, y: head?.y ?? 0 },
    chest: { x: MIDDLE_X, y: SHOULDER_Y },
    hips: { x: MIDDLE_X, y: HIP_Y },
    hands: [armJoints(MIDDLE_X, arms.right, 1)[2], armJoints(MIDDLE_X, arms.left, 1)[2]],
    knees: [nearKnee, farKnee],
    feet: [nearFoot, farFoot],
  };
}

// of a person turned to the right and turned by the angle around the top left corner of its frame
export function turnedExtent(pose: PersonPose, angle: number): { readonly middle: number; readonly bottom: number } {
  const turn = radians(angle);
  const outline = turnedOutline(pose).map(({ x, y, radius }) => ({
    x: x * Math.cos(turn) - y * Math.sin(turn), y: x * Math.sin(turn) + y * Math.cos(turn), radius,
  }));
  return {
    middle: (Math.min(...outline.map(({ x, radius }) => x - radius)) + Math.max(...outline.map(({ x, radius }) => x + radius))) / 2,
    bottom: Math.max(...outline.map(({ y, radius }) => y + radius)),
  };
}

// the middle of a thing that the person carries, in the frame of the person
export function carriedPoint(gender: Gender, { moving, turn, arms }: PersonPose, isSitting: boolean): Point {
  if (isSitting) {
    return LAP;
  }
  if (!moving) {
    return STANDING_HANDS[gender];
  }
  const [, , wrist] = turn === 0 ? armJoints(MIDDLE_X + SHOULDER_X, arms.left, 1) : armJoints(MIDDLE_X, arms[turn === 1 ? 'right' : 'left'], turn);
  return wrist;
}

function drawStroke(graphics: Phaser.GameObjects.Graphics, points: readonly Point[], width: number, color: number): void {
  graphics.lineStyle(width, color).fillStyle(color);
  points.forEach((point, i) => {
    const next = points[i + 1];
    if (next !== undefined) {
      graphics.lineBetween(point.x, point.y, next.x, next.y);
    }
    graphics.fillCircle(point.x, point.y, width / 2);
  });
}

function drawClothes(graphics: Phaser.GameObjects.Graphics, points: readonly Point[], width: number, color: number, outline: number): void {
  drawStroke(graphics, points, width + 2 * OUTLINE, outline);
  drawStroke(graphics, points, width, color);
}

function drawArm(graphics: Phaser.GameObjects.Graphics, [shoulder, elbow, wrist]: Joints, { skin, sleeve, sleeveOutline, longClothes }: LimbClothes): void {
  drawStroke(graphics, [shoulder, elbow, wrist], ARM_WIDTH, skin);
  graphics.fillCircle(wrist.x, wrist.y, HAND_RADIUS);
  const covered = longClothes ? [shoulder, elbow, between(elbow, wrist, KIMONO_SLEEVE_SHARE)] : [shoulder, between(shoulder, elbow, SLEEVE_SHARE)];
  drawClothes(graphics, covered, SLEEVE_WIDTH, sleeve, sleeveOutline);
}

function drawLeg(graphics: Phaser.GameObjects.Graphics, [hip, knee, ankle]: Joints, side: Side, { skin, trousers, trousersOutline, longClothes }: LimbClothes): void {
  drawStroke(graphics, [knee, ankle], ARM_WIDTH, skin);
  graphics.fillEllipse(ankle.x + side * TOES, ankle.y + SOLE_UNDER_ANKLE - FOOT_HEIGHT / 2, FOOT_WIDTH, FOOT_HEIGHT);
  drawClothes(graphics, [hip, knee, between(knee, ankle, longClothes ? KIMONO_TROUSERS_SHARE : TROUSERS_SHARE)], TROUSERS_WIDTH, trousers, trousersOutline);
}

// in the frame of the person, like its pictures: the caller puts both drawings where the pictures are
export function drawLimbs({ behind, inFront }: LimbDrawing, { gender, pose, kimonoColor, outfit, height, stepLift, jumpPoseShare, isLying }: LimbParams): void {
  behind.clear();
  inFront.clear();
  if (!pose.moving) {
    return;
  }
  if (!isLying) {
    behind.fillStyle(SHADOW_COLOR, SHADOW_ALPHA).fillEllipse(MIDDLE_X, SHADOW_Y + height, SHADOW_WIDTH, SHADOW_HEIGHT);
  }

  const { arms, legs, turn } = pose;
  const leg = (x: number, limb: LimbPose, side: Side): Joints => joints({ x, y: HIP_Y }, limb, side, [THIGH, SHIN]);
  const near = limbClothes(NEAR_COLORS[gender], kimonoColor, outfit);
  if (turn === 0) {
    // the left of a person who faces the player is on the right of the window
    for (const [own, side] of [
      ['left', 1],
      ['right', -1],
    ] as const) {
      drawLeg(behind, leg(MIDDLE_X + side * HIP_X, legs[own], side), side, near);
      drawArm(inFront, armJoints(MIDDLE_X + side * SHOULDER_X, arms[own], side), near);
    }
    return;
  }

  const [nearSide, farSide] = turn === 1 ? (['right', 'left'] as const) : (['left', 'right'] as const);
  const far = limbClothes(FAR_COLORS[gender], kimonoColor && mixColors(kimonoColor, SHADOW_COLOR, KIMONO_FAR_SHADE), outfit);
  const nearLeg = leg(MIDDLE_X, legs[nearSide], turn);
  const farLeg = leg(MIDDLE_X, legs[farSide], turn);
  // spread legs reach less deep: the hips go down under the T-shirt until the lower foot is on the floor
  const lowestSole = Math.max(nearLeg[2].y, farLeg[2].y) + SOLE_UNDER_ANKLE;
  const sink = (1 - jumpPoseShare) * (SOLE_Y - lowestSole) + stepLift;
  const sunk = ([hip, knee, ankle]: Joints): Joints => [
    { x: hip.x, y: hip.y + sink },
    { x: knee.x, y: knee.y + sink },
    { x: ankle.x, y: ankle.y + sink },
  ];
  drawArm(behind, armJoints(MIDDLE_X, arms[farSide], turn), far);
  drawLeg(behind, sunk(farLeg), turn, far);
  drawLeg(behind, sunk(nearLeg), turn, near);
  drawArm(inFront, armJoints(MIDDLE_X, arms[nearSide], turn), near);
}

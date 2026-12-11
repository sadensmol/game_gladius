import type * as Phaser from 'phaser';

import { BJJ_COACH } from '../assets';
import type { BjjMove } from '../bjj-training';
import { PERSON_FRAME, type PersonPose, radians } from '../person-motion';
import { drawLimbs, FOREARM, HAND_RADIUS, MIDDLE_X, SHOULDER_Y, UPPER_ARM } from './person-limbs';

type Angles = readonly [number, number, number, number];
type Frame = { readonly angle: number; readonly shift: number; readonly arms: Angles; readonly legs: Angles };

const STAND: Frame = { angle: 0, shift: 0, arms: [15, -15, 10, 15], legs: [0, 0, 0, 0] };
const FRAMES: Readonly<Record<BjjMove, readonly Frame[]>> = {
  frame: [STAND,
    { angle: 0, shift: 0, arms: [55, -120, 15, 75], legs: [8, -8, -8, 8] },
    { angle: -4, shift: 0, arms: [70, -125, 45, -80], legs: [8, -8, -8, 8] }, STAND],
  'hip-escape': [STAND,
    { angle: -85, shift: 15, arms: [55, -120, 65, -130], legs: [65, -90, 35, -65] },
    { angle: -110, shift: -45, arms: [70, -110, 65, -100], legs: [25, -110, 65, 10] }, STAND],
  'technical-stand-up': [STAND,
    { angle: -25, shift: 0, arms: [-35, -35, 60, -90], legs: [85, 85, 75, 25] },
    { angle: 35, shift: -10, arms: [0, 0, 65, -95], legs: [-110, -40, 60, -90] }, STAND],
  bridge: [STAND,
    { angle: -90, shift: 0, arms: [5, 20, 10, 30], legs: [75, -100, 70, -100] },
    { angle: -110, shift: 0, arms: [0, 20, 5, 20], legs: [-60, -65, -60, -65] }, STAND],
  'hip-switch': [STAND,
    { angle: 15, shift: -12, arms: [-20, 5, 40, -70], legs: [85, -70, -60, 65] },
    { angle: -15, shift: 12, arms: [40, -70, -20, 5], legs: [-60, 65, 85, -70] }, STAND],
};

export type BjjAction = { readonly move: BjjMove; readonly progress: number };
export type BjjActorPlace = {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly angle: number;
  readonly pose: PersonPose;
};

export function bjjMovement({ move, progress }: BjjAction): Frame {
  const position = Math.min(1, Math.max(0, progress)) * 3;
  const index = Math.min(2, Math.floor(position));
  const from = FRAMES[move][index] ?? STAND;
  const to = FRAMES[move][index + 1] ?? STAND;
  const share = (1 - Math.cos(Math.PI * (position - index))) / 2;
  const arms: Angles = [
    from.arms[0] + share * (to.arms[0] - from.arms[0]), from.arms[1] + share * (to.arms[1] - from.arms[1]),
    from.arms[2] + share * (to.arms[2] - from.arms[2]), from.arms[3] + share * (to.arms[3] - from.arms[3]),
  ];
  const legs: Angles = [
    from.legs[0] + share * (to.legs[0] - from.legs[0]), from.legs[1] + share * (to.legs[1] - from.legs[1]),
    from.legs[2] + share * (to.legs[2] - from.legs[2]), from.legs[3] + share * (to.legs[3] - from.legs[3]),
  ];
  return { angle: from.angle + share * (to.angle - from.angle), shift: from.shift + share * (to.shift - from.shift), arms, legs };
}

function toPose({ arms, legs }: Frame): PersonPose {
  return {
    moving: true, turn: 1,
    arms: { right: { upper: arms[0], lower: arms[1] }, left: { upper: arms[2], lower: arms[3] } },
    legs: { right: { upper: legs[0], lower: legs[1] }, left: { upper: legs[2], lower: legs[3] } },
  };
}

export type BjjPlacement = {
  readonly middleX: number;
  readonly floorY: number;
  readonly size: number;
};

export function bjjActorPlace(action: BjjAction, { middleX, floorY, size }: BjjPlacement): BjjActorPlace {
  const frame = bjjMovement(action);
  const pose = toPose(frame);
  const turn = radians(frame.angle);
  const unit = size / PERSON_FRAME;
  const points = [{ x: 165, y: 55 }, { x: 235, y: 55 }, { x: 150, y: 270 }, { x: 250, y: 270 }];
  for (const [limbs, y, lengths, radius] of [
    [pose.arms, SHOULDER_Y, [UPPER_ARM, FOREARM], HAND_RADIUS],
    [pose.legs, 250, [58, 58], 18],
  ] as const) {
    for (const limb of [limbs.left, limbs.right]) {
      const joint = { x: MIDDLE_X + lengths[0] * Math.sin(radians(limb.upper)), y: y + lengths[0] * Math.cos(radians(limb.upper)) };
      const end = { x: joint.x + lengths[1] * Math.sin(radians(limb.lower)), y: joint.y + lengths[1] * Math.cos(radians(limb.lower)) };
      for (const point of [joint, end]) {
        points.push({ x: point.x - radius, y: point.y - radius }, { x: point.x + radius, y: point.y + radius });
      }
    }
  }
  const rotated = points.map(({ x, y }) => ({ x: x * Math.cos(turn) - y * Math.sin(turn), y: x * Math.sin(turn) + y * Math.cos(turn) }));
  const left = Math.min(...rotated.map(({ x }) => x));
  const right = Math.max(...rotated.map(({ x }) => x));
  return {
    x: middleX - unit * (left + right) / 2 + unit * frame.shift,
    y: floorY - unit * Math.max(...rotated.map(({ y }) => y)),
    size, angle: frame.angle, pose,
  };
}

export function addBjjCoach(scene: Phaser.Scene, depth: number): {
  readonly show: (place: BjjActorPlace, visible: boolean) => void;
  readonly destroy: () => void;
} {
  const behind = scene.add.graphics().setDepth(depth);
  const body = scene.add.image(0, 0, BJJ_COACH.key).setOrigin(0).setDepth(depth);
  const inFront = scene.add.graphics().setDepth(depth);
  return {
    show: ({ x, y, size, angle, pose }, visible) => {
      body.setPosition(x, y).setDisplaySize(size, size).setAngle(angle).setVisible(visible);
      for (const drawing of [behind, inFront]) {
        drawing.setPosition(x, y).setAngle(angle).setScale(size / PERSON_FRAME).setVisible(visible);
      }
      if (visible) {
        drawLimbs({ behind, inFront }, { gender: 'boy', pose, kimonoColor: 0xf28c28, height: 0, stepLift: 0, jumpPoseShare: 1, isLying: true });
      }
    },
    destroy: () => {
      behind.destroy();
      body.destroy();
      inFront.destroy();
    },
  };
}

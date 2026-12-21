import type * as Phaser from 'phaser';

import { BJJ_COACH } from '../assets';
import type { BjjMove } from '../bjj-training';
import { PERSON_FRAME, type PersonPose, radians } from '../person-motion';
import { drawLimbs, turnedOutline } from './person-limbs';

type Angles = readonly [number, number, number, number];
export type Frame = { readonly angle: number; readonly shift: number; readonly arms: Angles; readonly legs: Angles };

const STAND: Frame = { angle: 0, shift: 0, arms: [15, -15, 10, 15], legs: [0, 0, 0, 0] };
const FRAMES: Readonly<Record<BjjMove, readonly Frame[]>> = {
  frame: [STAND,
    { angle: -6, shift: -8, arms: [65, -150, 35, -145], legs: [15, -12, -12, 12] },
    { angle: -10, shift: -12, arms: [45, -165, 65, -155], legs: [22, -20, -18, 15] },
    { angle: -6, shift: -8, arms: [65, -150, 35, -145], legs: [15, -12, -12, 12] }, STAND],
  'hip-escape': [STAND,
    { angle: -82, shift: 24, arms: [70, -130, 50, -140], legs: [-95, -15, -70, 35] },
    { angle: -94, shift: -50, arms: [55, -145, 70, -125], legs: [-45, -60, -100, 20] },
    { angle: -82, shift: -65, arms: [70, -130, 50, -140], legs: [-95, -15, -70, 35] }, STAND],
  'technical-stand-up': [STAND,
    { angle: -20, shift: 0, arms: [-45, -20, 70, -110], legs: [80, -25, 75, 75] },
    { angle: 18, shift: 12, arms: [-25, -15, 65, -125], legs: [-80, -55, 50, -45] },
    { angle: 8, shift: 20, arms: [15, -60, 65, -135], legs: [-35, -20, 20, -15] }, STAND],
  bridge: [STAND,
    { angle: -88, shift: 0, arms: [5, -60, 10, -45], legs: [-85, -10, -80, -5] },
    { angle: -105, shift: 5, arms: [5, -70, 10, -55], legs: [-75, -35, -70, -30] },
    { angle: -88, shift: 0, arms: [5, -60, 10, -45], legs: [-85, -10, -80, -5] }, STAND],
  'hip-switch': [STAND,
    { angle: -12, shift: -18, arms: [-35, -10, 30, 10], legs: [90, -60, -75, 65] },
    { angle: 0, shift: 0, arms: [-20, 0, 20, 0], legs: [70, -75, -70, 75] },
    { angle: 12, shift: 18, arms: [30, 10, -35, -10], legs: [-75, 65, 90, -60] }, STAND],
};

export function blendFrames(_frames: readonly Frame[], _progress: number): Frame {
  return STAND;
}

export type BjjAction = { readonly move: BjjMove; readonly progress: number };
export type BjjActorPlace = {
  readonly x: number;
  readonly y: number;
  readonly size: number;
  readonly angle: number;
  readonly pose: PersonPose;
};

export function bjjMovement({ move, progress }: BjjAction): Frame {
  const position = Math.min(1, Math.max(0, progress)) * (FRAMES[move].length - 1);
  const index = Math.min(FRAMES[move].length - 2, Math.floor(position));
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
  const rotated = turnedOutline(pose).map(({ x, y, radius }) => ({
    x: x * Math.cos(turn) - y * Math.sin(turn), y: x * Math.sin(turn) + y * Math.cos(turn), radius,
  }));
  const left = Math.min(...rotated.map(({ x, radius }) => x - radius));
  const right = Math.max(...rotated.map(({ x, radius }) => x + radius));
  return {
    x: middleX - unit * (left + right) / 2 + unit * frame.shift,
    y: floorY - unit * Math.max(...rotated.map(({ y, radius }) => y + radius)),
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

import type * as Phaser from 'phaser';
import type { CombatMove, PublicCombat } from '../meet/gameplay';
import type { PersonPose } from '../person-motion';
import { turnedOutline } from './person-limbs';
import type { BjjActorPlace, BjjPlacement } from './bjj-movement';

export type Facing = -1 | 1;

export function combatFacing(_selfX: number, _fighterXs: readonly number[]): Facing {
  return 1;
}

export function combatActorPlace(action: PublicCombat, { middleX, floorY, size }: BjjPlacement, _facing: Facing): BjjActorPlace {
  const progress = action.elapsedMs < 900 ? action.elapsedMs / 900
    : action.elapsedMs < 1350 ? 1 : (1950 - action.elapsedMs) / 600;
  const bend = Math.sin(Math.max(0, Math.min(1, progress)) * Math.PI / 2);
  const move = action.move ?? 'frame';
  const low = move === 'sprawl' || move === 'hip-escape';
  const angle = (move === 'hip-escape' ? -78 : move === 'sprawl' ? -62 : move === 'body-lock' ? -12 : move === 'frame' ? -8 : 25) * bend;
  const pose: PersonPose = {
    moving: true, turn: 1,
    arms: { right: { upper: (move === 'frame' ? 70 : 50) * bend, lower: -110 * bend },
      left: { upper: (move === 'single-leg' ? 80 : 55) * bend, lower: -125 * bend } },
    legs: { right: { upper: (low ? -80 : -45) * bend, lower: (low ? 15 : 85) * bend },
      left: { upper: (low ? -60 : 35) * bend, lower: (low ? 30 : -60) * bend } },
  };
  const turn = angle * Math.PI / 180;
  const outline = turnedOutline(pose).map(({ x, y, radius }) => ({
    x: x * Math.cos(turn) - y * Math.sin(turn), y: x * Math.sin(turn) + y * Math.cos(turn), radius,
  }));
  return { x: middleX - size / 800 * (Math.min(...outline.map(({ x, radius }) => x - radius)) + Math.max(...outline.map(({ x, radius }) => x + radius))),
    y: floorY - size / 400 * Math.max(...outline.map(({ y, radius }) => y + radius)), size, angle, pose };
}

function iconPerson(g: Phaser.GameObjects.Graphics, points: readonly number[], color: number): void {
  const [x = 0, y = 0, hipX = 0, hipY = 0, handX = 0, handY = 0, footX = 0, footY = 0] = points;
  g.fillStyle(0xf2c7a0).fillCircle(x, y - 9, 5).lineStyle(7, color).lineBetween(x, y, hipX, hipY)
    .lineStyle(4, color).lineBetween(x, y + 2, handX, handY).lineBetween(hipX, hipY, footX, footY);
}

export function drawCombatIcon(g: Phaser.GameObjects.Graphics, move: CombatMove): void {
  g.clear().fillStyle(0xd8e8f4).fillRoundedRect(-45, -30, 90, 60, 8);
  g.lineStyle(2, 0x7c9eb7).lineBetween(-38, 23, 38, 23);
  switch (move) {
    case 'double-leg':
      iconPerson(g, [15, -12, 15, 7, -5, 2, 22, 23], 0xe59032);
      iconPerson(g, [-12, 3, -30, 14, 20, 12, -15, 23], 0x287fb5); break;
    case 'single-leg':
      iconPerson(g, [15, -12, 17, 5, -4, 3, 32, 23], 0xe59032);
      iconPerson(g, [-12, -2, -25, 12, 13, 12, -12, 23], 0x287fb5);
      g.lineStyle(4, 0xe59032).lineBetween(17, 5, -2, 12); break;
    case 'body-lock':
      iconPerson(g, [12, -12, 16, 8, -6, 2, 24, 23], 0xe59032);
      iconPerson(g, [-8, -12, -12, 8, 20, 3, 3, 23], 0x287fb5); break;
    case 'sprawl':
      iconPerson(g, [12, 10, -17, 6, 28, 23, -36, 23], 0x287fb5);
      iconPerson(g, [23, 4, 35, 14, 4, 18, 30, 23], 0xe59032); break;
    case 'frame':
      iconPerson(g, [-15, -12, -18, 8, 3, -10, -24, 23], 0x287fb5);
      iconPerson(g, [20, -12, 23, 8, 5, -5, 28, 23], 0xe59032);
      g.lineStyle(4, 0x287fb5).lineBetween(3, -10, 3, 3); break;
    case 'hip-escape':
      iconPerson(g, [-26, 13, -2, 20, -14, 2, 18, 7], 0x287fb5);
      g.lineStyle(3, 0x287fb5).lineBetween(27, 13, 37, 13).lineBetween(27, 13, 32, 8).lineBetween(27, 13, 32, 18); break;
  }
}

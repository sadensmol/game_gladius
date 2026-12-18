import { describe, expect, it, vi } from 'vitest';

import { BUTTON_INSET, BUTTON_PITCH, BUTTON_RADIUS } from '../../scenes/button-place';
import { hallLayout, hallPetPose } from '../../scenes/hall';
import { roomScale } from '../../scenes/room-geometry';
import { bounds, HallGame, type Size } from './scene-game';

vi.mock('phaser', () => ({ Scene: class {}, Scale: { Events: { RESIZE: 'resize' } } }));

const PORTRAIT: Size = { width: 820, height: 1180 };
const LANDSCAPE: Size = { width: 1180, height: 820 };
const DESKTOP: Size = { width: 1280, height: 720 };

function patrolBounds({ width, height }: Size) {
  const { pet, sofa, door, leftDoor } = hallLayout(width, height);
  const scale = roomScale(width, height);
  const min = Math.max(leftDoor.x + leftDoor.width + 8 * scale, sofa.x, (BUTTON_INSET + BUTTON_PITCH + BUTTON_RADIUS + 8) * scale);
  const max = Math.max(min, Math.min(door.x - 8 * scale, sofa.x + sofa.width, width - (BUTTON_INSET + BUTTON_RADIUS + 8) * scale) - pet.width);
  return { min, max };
}

function relativeShare(left: number, size: Size): number {
  const { min, max } = patrolBounds(size);
  return (left - min) / (max - min);
}

describe('TECH-160 B1 aspect-ratio resize continuity', () => {
  it('preserves normalized patrol share and facing direction across portrait, landscape, and desktop aspect ratios', () => {
    for (const elapsedMs of [4_000, 12_000, 30_000, 47_500]) {
      const portrait = hallPetPose(PORTRAIT.width, PORTRAIT.height, elapsedMs);
      const landscape = hallPetPose(LANDSCAPE.width, LANDSCAPE.height, elapsedMs);
      const desktop = hallPetPose(DESKTOP.width, DESKTOP.height, elapsedMs);

      const pShare = relativeShare(portrait.box.x, PORTRAIT);
      const lShare = relativeShare(landscape.box.x, LANDSCAPE);
      const dShare = relativeShare(desktop.box.x, DESKTOP);

      expect(pShare).toBeGreaterThanOrEqual(0);
      expect(pShare).toBeLessThanOrEqual(1);
      expect(lShare).toBeCloseTo(pShare, 6);
      expect(dShare).toBeCloseTo(pShare, 6);
      expect(landscape.direction).toBe(portrait.direction);
      expect(desktop.direction).toBe(portrait.direction);
    }
  });

  it('reprojects without teleport or flip across live rotation, hidden settings resize, and mid-stroke resize', () => {
    const game = new HallGame('cat', PORTRAIT);
    game.run(30_000, 250);
    const shareBefore = relativeShare(bounds(game.pet()).left, PORTRAIT);
    const flipBefore = game.pet().flipX;

    for (const nextSize of [LANDSCAPE, DESKTOP, PORTRAIT]) {
      game.resize(nextSize);
      expect(relativeShare(bounds(game.pet()).left, nextSize)).toBeCloseTo(shareBefore, 4);
      expect(game.pet().flipX).toBe(flipBefore);
    }

    game.settings('settings');
    game.resize(LANDSCAPE);
    game.run(60_000, 1_000);
    game.wake({ name: 'Renamed during hidden rotate', petName: 'Same cat' });
    expect(relativeShare(bounds(game.pet()).left, LANDSCAPE)).toBeCloseTo(shareBefore, 4);
    expect(game.pet().flipX).toBe(flipBefore);

    game.resize(PORTRAIT);
    game.approach();
    const petBox = bounds(game.pet());
    const liveHand = game.shown().find((node) => node.kind === 'circle' && node.interactive && Math.abs(node.x - (petBox.left + petBox.width / 2)) < 2)
      ?? expect.fail('live pet hand before mid-stroke rotation');
    const strokeShare = relativeShare(petBox.left, PORTRAIT);
    const strokeFlip = game.pet().flipX;

    game.tap(liveHand);
    game.run(300, 100);
    expect(game.hearts()).toHaveLength(3);

    game.resize(LANDSCAPE);
    const rotatedBox = bounds(game.pet());
    expect(relativeShare(rotatedBox.left, LANDSCAPE)).toBeCloseTo(strokeShare, 4);
    expect(game.pet().flipX).toBe(strokeFlip);
    expect(game.hearts()).toHaveLength(3);
    const rotatedHand = game.shown().find((node) => node.kind === 'circle' && node.interactive && Math.abs(node.x - (rotatedBox.left + rotatedBox.width / 2)) < 2);
    expect(rotatedHand, 'live pet hand remains within HAND_REACH after mid-stroke rotation').toBeDefined();
  });
});

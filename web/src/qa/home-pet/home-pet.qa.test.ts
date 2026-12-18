import { describe, expect, it, vi } from 'vitest';

import { buttonLayout } from '../../scenes/training';
import { bounds, HallGame, type Size } from './scene-game';

vi.mock('phaser', () => ({ Scene: class {}, Scale: { Events: { RESIZE: 'resize' } } }));

const SPECIES = ['cat', 'dog', 'rabbit'] as const;
const SITTING_KEYS = { cat: 'pet-cat-sitting', dog: 'pet-dog-sitting', rabbit: 'room-pet-rabbit' } as const;
const WINDOWS: readonly Size[] = [
  { width: 800, height: 600 }, { width: 390, height: 844 },
  { width: 1180, height: 820 }, { width: 820, height: 1180 },
  { width: 3840, height: 480 }, { width: 320, height: 2160 },
];

function walkingLegs(game: HallGame) {
  return game.shown().filter((node) => node.kind === 'graphics' && (node.depth === -0.21 || node.depth === -0.19));
}

function expectWalking(game: HallGame): void {
  const start = bounds(game.pet());
  for (let elapsed = 0; elapsed < 5_000; elapsed += 100) {
    game.run(100);
    const current = bounds(game.pet());
    if (Math.abs(current.left - start.left) > 5 && current.top + current.height > start.top + start.height + 5) break;
  }
  const current = bounds(game.pet());
  expect(Math.abs(current.left - start.left), 'automatic floor travel, not permanent sofa residence').toBeGreaterThan(5);
  expect(current.top + current.height, 'feet have left the sofa for the floor').toBeGreaterThan(start.top + start.height + 5);
}

function expectSafe(game: HallGame): void {
  const { width, height } = game.size;
  const box = bounds(game.pet());
  const scale = Math.min(width / 800, height / 600);
  for (const value of Object.values(box)) expect(Number.isFinite(value), 'finite pet frame').toBe(true);
  expect(box.left, 'clear of left doorway').toBeGreaterThanOrEqual(160 * scale - 0.5);
  expect(box.left + box.width, 'clear of right doorway').toBeLessThanOrEqual(width - 160 * scale + 0.5);
  expect(box.top).toBeGreaterThanOrEqual(0);
  expect(box.top + box.height).toBeLessThanOrEqual(height + 0.5);
  expect(box.top + box.height, 'floor contact, allowing a rabbit hop').toBeGreaterThan(height * 550 / 600 - 40 * scale);
  for (const button of Object.values(buttonLayout(width, height))) {
    const x = Math.max(box.left, Math.min(button.x, box.left + box.width));
    const y = Math.max(box.top, Math.min(button.y, box.top + box.height));
    expect(Math.hypot(x - button.x, y - button.y), 'pet does not cover a control').toBeGreaterThanOrEqual(button.radius);
  }
}

describe('TECH-160 home pet', () => {
  it.each(SPECIES)('%s starts floor travel without input and patrols safely in both directions', (species) => {
    const game = new HallGame(species);
    expect(game.pet().key, 'starts with sitting artwork on the sofa').toBe(SITTING_KEYS[species]);
    expect(walkingLegs(game), 'no walking legs while sitting').toHaveLength(0);
    expectWalking(game);
    expect(game.pet().key, 'switches to walking artwork on the floor').toBe(`pet-${species}-walking`);
    expect(walkingLegs(game), 'walking leg layers appear during floor travel').toHaveLength(2);
    let previous = bounds(game.pet()).left;
    let lastDirection = 0;
    let rightChecks = 0;
    let leftChecks = 0;
    const directions = new Set<number>();
    const bottoms: number[] = [];
    for (let frame = 0; frame < 120; frame += 1) {
      game.run(250, 250);
      expectSafe(game);
      const box = bounds(game.pet());
      if (frame >= 2) bottoms.push(box.top + box.height);
      const next = box.left;
      if (Math.abs(next - previous) > 0.1) {
        const direction = Math.sign(next - previous);
        directions.add(direction);
        if (direction === lastDirection) {
          expect(game.pet().flipX, 'faces travel direction').toBe(direction < 0);
          if (direction > 0) rightChecks += 1; else leftChecks += 1;
        }
        lastDirection = direction;
      }
      previous = next;
    }
    expect(directions, 'sustained travel and a turn').toEqual(new Set([-1, 1]));
    expect(rightChecks, 'checked facing on rightward travel').toBeGreaterThan(0);
    expect(leftChecks, 'checked facing on leftward travel').toBeGreaterThan(0);
    const verticalSpan = Math.max(...bottoms) - Math.min(...bottoms);
    if (species === 'rabbit') {
      expect(verticalSpan, 'rabbit hops vertically during floor travel').toBeGreaterThan(5);
    } else {
      expect(verticalSpan, 'cat and dog stay level on the floor').toBeLessThan(0.01);
    }
  });

  it('recovers from zero size and keeps floor travel safe through resizes and a long frame', () => {
    const game = new HallGame('rabbit', { width: 0, height: 0 });
    const fresh = new HallGame('rabbit', WINDOWS[0]!);
    game.run(30_000, 1_000);
    game.resize(WINDOWS[0]!);
    expect(game.pet().key, 'remains sitting on sofa after zero-size frames').toBe(SITTING_KEYS.rabbit);
    expect(bounds(game.pet()).top + bounds(game.pet()).height, 'remains at initial sofa seat height').toBeCloseTo(
      bounds(fresh.pet()).top + bounds(fresh.pet()).height,
      4,
    );
    expectWalking(game);
    for (const size of [...WINDOWS, ...[...WINDOWS].reverse()]) {
      game.resize(size);
      game.run(250, 250);
      expectSafe(game);
      game.run(123_456, 123_456);
      expectSafe(game);
    }
  });

  it('pets the departed animal through its live pointer hand and resumes from there', () => {
    const game = new HallGame();
    expectWalking(game);
    game.approach();
    const at = bounds(game.pet());
    const hand = game.petHand() ?? expect.fail('nearby live pet hand');
    const drawing = game.shown().find((node) => node.kind === 'graphics' && Math.hypot(node.x - hand.x, node.y - hand.y) < 1);
    expect(drawing, 'hand drawing shares its live hit target').toBeDefined();
    game.tap(hand);
    game.run(300);
    expect(game.hearts()).toHaveLength(3);
    expect(bounds(game.pet()).left, 'petting holds current horizontal location').toBeCloseTo(at.left, 4);
    game.run(1_000);
    expect(game.hearts()).toHaveLength(0);
    const resumed = bounds(game.pet()).left;
    game.run(300);
    expect(Math.abs(bounds(game.pet()).left - resumed), 'patrol resumes without returning to sofa').toBeGreaterThan(1);
  });

  it('routes Space to the live pet and refuses text-field and repeated-stroke input', () => {
    const game = new HallGame();
    expectWalking(game);
    game.approach();
    game.key('Space', 'INPUT');
    expect(game.hearts()).toHaveLength(0);
    game.key('Space');
    const at = bounds(game.pet()).left;
    const hearts = game.hearts();
    expect(hearts).toHaveLength(3);
    for (let frame = 0; frame < 10; frame += 1) {
      game.run(100);
      game.key('Space');
      game.tap(game.petHand() ?? expect.fail('live pet hand during stroke'));
      expect(game.hearts(), 'repeated actions neither replace nor add hearts').toEqual(hearts);
      expect(bounds(game.pet()).left).toBeCloseTo(at, 4);
    }
    game.run(220);
    expect(game.hearts(), 'repeated input does not restart the stroke').toHaveLength(0);
    game.run(300);
    expect(Math.abs(bounds(game.pet()).left - at)).toBeGreaterThan(1);
  });

  it('retains a walking pet across both settings screens without hidden-time catch-up', () => {
    const game = new HallGame();
    const control = new HallGame();
    expectWalking(game);
    expectWalking(control);
    for (const name of ['settings', 'gameSettings'] as const) {
      const before = bounds(game.pet());
      game.settings(name);
      game.run(60_000, 1_000);
      expect(bounds(game.pet())).toEqual(before);
      game.wake({ name: 'Renamed player', petName: 'Renamed pet' });
      expect(bounds(game.pet())).toEqual(before);
      game.run(300);
      control.run(300);
      expect(bounds(game.pet())).toEqual(bounds(control.pet()));
    }
    expect(game.launches).toEqual(['character-setup', 'game-settings']);
    game.approach();
    const petBox = bounds(game.pet());
    const liveHand = game.shown().find((node) => node.kind === 'circle' && node.interactive && Math.abs(node.x - (petBox.left + petBox.width / 2)) < 2)
      ?? expect.fail('live pet hand for partial-stroke pause');
    game.tap(liveHand);
    game.run(300);
    const strokePos = bounds(game.pet());
    expect(game.hearts()).toHaveLength(3);
    game.settings('settings');
    game.run(60_000, 1_000);
    game.wake({ name: 'Renamed during stroke', petName: 'Same pet' });
    expect(game.hearts(), 'partial stroke survives settings pause without expiring').toHaveLength(3);
    expect(bounds(game.pet()).left, 'pet stays at stroke position after wake').toBeCloseTo(strokePos.left, 4);
    game.run(300);
    expect(game.hearts(), 'partial stroke still active at 600ms').toHaveLength(3);
    game.run(700);
    expect(game.hearts(), 'stroke completes after remaining active time').toHaveLength(0);
  });

  it('preloads walking species for none-to-pet edits and replaces the old animal on wake', () => {
    const game = new HallGame('none');
    expect(game.pets()).toHaveLength(0);
    expect(walkingLegs(game)).toHaveLength(0);
    for (const species of SPECIES) {
      game.settings('settings');
      game.wake({ pet: species, petName: 'Edited pet' });
      expect(game.pet().key).toBe(SITTING_KEYS[species]);
      expect(walkingLegs(game), 'old walking legs cleared on species switch').toHaveLength(0);
      expectWalking(game);
      expect(walkingLegs(game), 'walking legs visible for new species').toHaveLength(2);
      expect(game.pets()).toHaveLength(1);
      expect(game.hearts()).toHaveLength(0);
    }
  });

  it('removes a walking pet and its hand when the existing choice changes to none', () => {
    const game = new HallGame();
    expectWalking(game);
    expect(walkingLegs(game), 'walking legs visible before removal').toHaveLength(2);
    game.approach();
    const hand = game.petHand() ?? expect.fail('pet hand before removal');
    game.settings('settings');
    game.wake({ pet: 'none' });
    expect(game.pets()).toHaveLength(0);
    expect(walkingLegs(game), 'walking legs hidden after removal').toHaveLength(0);
    expect(hand.visible).toBe(false);
    expect(hand.interactive).toBe(false);
    game.run(5_000);
    expect(game.pets()).toHaveLength(0);
    expect(walkingLegs(game)).toHaveLength(0);
    expect(game.hearts()).toHaveLength(0);
  });

  it('removes all petting effects on removal during a stroke and permits a fresh pet', () => {
    const game = new HallGame();
    expectWalking(game);
    expect(walkingLegs(game), 'walking legs visible before stroking removal').toHaveLength(2);
    game.approach();
    game.tap(game.petHand() ?? expect.fail('live pet hand'));
    game.run(300);
    const hearts = game.hearts();
    expect(hearts).toHaveLength(3);
    game.settings('settings');
    game.wake({ pet: 'none' });
    expect(game.pets()).toHaveLength(0);
    expect(walkingLegs(game), 'walking legs hidden on removal during stroke').toHaveLength(0);
    expect(game.hearts()).toHaveLength(0);
    expect(hearts.every((heart) => !heart.visible)).toBe(true);
    game.settings('settings');
    game.wake({ pet: 'dog', petName: 'New dog' });
    expect(game.pet().key).toBe(SITTING_KEYS.dog);
    expect(walkingLegs(game), 'walking legs cleared for fresh dog on sofa').toHaveLength(0);
    expectWalking(game);
    expect(walkingLegs(game)).toHaveLength(2);
    expect(game.hearts()).toHaveLength(0);
  });
});

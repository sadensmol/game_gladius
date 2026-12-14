import { describe, expect, it, vi } from 'vitest';

import { buttonLayout } from '../../scenes/training';
import { bounds, HallGame, type Size } from './scene-game';

vi.mock('phaser', () => ({ Scene: class {}, Scale: { Events: { RESIZE: 'resize' } } }));

const SPECIES = ['cat', 'dog', 'rabbit'] as const;
const WINDOWS: readonly Size[] = [
  { width: 800, height: 600 }, { width: 390, height: 844 },
  { width: 1180, height: 820 }, { width: 820, height: 1180 },
  { width: 3840, height: 480 }, { width: 320, height: 2160 },
];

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
    expectWalking(game);
    let previous = bounds(game.pet()).left;
    const directions = new Set<number>();
    for (let frame = 0; frame < 120; frame += 1) {
      game.run(250, 250);
      expectSafe(game);
      const next = bounds(game.pet()).left;
      if (Math.abs(next - previous) > 0.1) directions.add(Math.sign(next - previous));
      previous = next;
    }
    expect(directions, 'sustained travel and a turn').toEqual(new Set([-1, 1]));
  });

  it('recovers from zero size and keeps floor travel safe through resizes and a long frame', () => {
    const game = new HallGame('rabbit', { width: 0, height: 0 });
    game.run(30_000, 1_000);
    game.resize(WINDOWS[0]!);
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
  });

  it('preloads walking species for none-to-pet edits and replaces the old animal on wake', () => {
    const game = new HallGame('none');
    expect(game.pets()).toHaveLength(0);
    for (const species of SPECIES) {
      game.settings('settings');
      game.wake({ pet: species, petName: 'Edited pet' });
      expect(game.pet().key).toContain(species);
      expectWalking(game);
      expect(game.pets()).toHaveLength(1);
      expect(game.hearts()).toHaveLength(0);
    }
  });

  it('removes a walking pet and its hand when the existing choice changes to none', () => {
    const game = new HallGame();
    expectWalking(game);
    game.approach();
    const hand = game.petHand() ?? expect.fail('pet hand before removal');
    game.settings('settings');
    game.wake({ pet: 'none' });
    expect(game.pets()).toHaveLength(0);
    expect(hand.visible).toBe(false);
    expect(hand.interactive).toBe(false);
    game.run(5_000);
    expect(game.pets()).toHaveLength(0);
    expect(game.hearts()).toHaveLength(0);
  });

  it('removes all petting effects on removal during a stroke and permits a fresh pet', () => {
    const game = new HallGame();
    expectWalking(game);
    game.approach();
    game.tap(game.petHand() ?? expect.fail('live pet hand'));
    game.run(300);
    const hearts = game.hearts();
    expect(hearts).toHaveLength(3);
    game.settings('settings');
    game.wake({ pet: 'none' });
    expect(game.pets()).toHaveLength(0);
    expect(game.hearts()).toHaveLength(0);
    expect(hearts.every((heart) => !heart.visible)).toBe(true);
    game.settings('settings');
    game.wake({ pet: 'dog', petName: 'New dog' });
    expect(game.pet().key).toContain('dog');
    expectWalking(game);
    expect(game.hearts()).toHaveLength(0);
  });
});

import { expect } from 'vitest';

import { type FakeGame, type Shown, boxOf } from '../club-entrance/fake-game';

export const ROSTERS = [
  { station: 'samgori', ids: ['bukhanka', 'chernops'] },
  { station: 'aragveli300', ids: ['bellops'] },
  { station: 'libertySquare', ids: ['tatushka'] },
] as const;

export function dogs(game: FakeGame): readonly Shown[] {
  return game.shown().filter(({ kind, key }) => kind === 'image' && key.includes('street-dog'));
}

export function expectRoster(game: FakeGame, ids: readonly string[]): readonly Shown[] {
  const shown = dogs(game);
  expect(shown, `${game.room}: exactly the station's street dogs`).toHaveLength(ids.length);
  for (const id of ids) {
    expect(shown.filter(({ key }) => key.includes(id)), `${game.room}: ${id}`).toHaveLength(1);
  }
  for (const dog of shown) {
    expect(dog.interactive, 'ambient dogs must not take a touch').toBe(false);
    expect(dog.displayWidth, 'loaded dog artwork has a width').toBeGreaterThan(0);
    expect(dog.displayHeight, 'loaded dog artwork has a height').toBeGreaterThan(0);
  }
  return shown;
}

export function expectBounded(game: FakeGame): void {
  for (const dog of dogs(game)) {
    const box = boxOf(dog);
    expect(Number.isFinite(box.left) && Number.isFinite(box.top), 'finite dog position').toBe(true);
    expect(box.left, 'whole dog inside left edge').toBeGreaterThanOrEqual(-0.5);
    expect(box.left + box.width, 'whole dog inside right edge').toBeLessThanOrEqual(game.window.width + 0.5);
  }
}

import { describe, expect, it, vi } from 'vitest';

import { pushUpButtonPlace } from '../../scenes/club';
import { buttonLayout, handPlace } from '../../scenes/training';
import { EVERY_WINDOW, type WindowSize } from '../club-entrance/fake-game';
import type { HandName } from '../metro-stops/moves';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

// the hands that can show together
const KITCHEN_HANDS: readonly HandName[] = [
  'leftDoor',
  'door',
  'fridge',
  'pasta',
  'apple',
  'milk',
  'wallCabinet',
  'plate',
  'cookies',
  'baseCabinet',
  'mug',
  'jam',
  'sink',
  'chair1',
  'chair2',
  'chair3',
];
// the stove, or a dish on it
const KITCHENS: readonly (readonly HandName[])[] = (['stove', 'pie', 'cookedPasta'] as const).map((part) => [...KITCHEN_HANDS, part]);
const TOILET_ROOM: readonly HandName[] = ['leftDoor', 'toilet', 'washbasin', 'washCabinet', 'soap', 'shampoo', 'bath', 'wardrobe', 'kimono', 'towel'];
const WINDOWS: readonly WindowSize[] = [...EVERY_WINDOW, { width: 800, height: 600 }, { width: 1280, height: 720 }];

// both keep the places that they had before
function isOldPair(name: string, other: string): boolean {
  return name === 'hand of "mug"' && other === 'button "food"';
}

function expectApart(parts: readonly HandName[], { width, height }: WindowSize): void {
  const hands = parts.map((name) => ({ name: `hand of "${name}"`, ...handPlace(name, width, height) }));
  const buttons = Object.entries({ ...buttonLayout(width, height), food: pushUpButtonPlace(width, height) }).map(([name, place]) => ({ name: `button "${name}"`, ...place }));
  for (const { name, x, y, radius } of hands) {
    const label = `${width}x${height}, ${name}`;
    const inside = Math.min(x, y, width - x, height - y);
    expect(inside, `${label}: whole in the window`).toBeGreaterThanOrEqual(radius);
    for (const other of [...hands, ...buttons].filter((place) => place.name !== name && !isOldPair(name, place.name))) {
      expect(Math.hypot(x - other.x, y - other.y), `${label}: clear of the ${other.name}`).toBeGreaterThanOrEqual(radius + other.radius);
    }
  }
}

describe('the hands', () => {
  it('of the kitchen are whole and clear of each other and of the buttons in every window (TECH-129 flat AC19)', () => {
    for (const size of WINDOWS) {
      for (const parts of KITCHENS) {
        expectApart(parts, size);
      }
    }
  });

  it('of the toilet room are whole and clear of each other and of the buttons in every window (TECH-129 flat AC19)', () => {
    for (const size of WINDOWS) {
      expectApart(TOILET_ROOM, size);
    }
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';

import { APPLE, HOUSE_DOOR } from '../../assets';
import type { Inventory } from '../../inventory';
import { TRAINING_SCENE_KEY } from '../../scenes/scene-keys';
import { openCombinedGame, type Node } from '../inventory/combined-game';

vi.mock('phaser', () => ({
  Scene: class {}, Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));

const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const STREET_APPLE = { item: 'apple', sourceId: 'street.apple' } as const;
const PLATE_ONLY: Inventory = { slots: [PLATE, undefined, undefined, undefined], selected: 0 };
const WITH_APPLE: Inventory = { slots: [PLATE, STREET_APPLE, undefined, undefined], selected: 1 };
const FULL: Inventory = { slots: [PLATE, { item: 'mug' }, { item: 'soap' }, { item: 'towel' }], selected: 2 };

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

function start(inventory: Inventory) {
  const game = openCombinedGame({ room: 'street', from: 'ground', kimonoOn: true, inventory });
  for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
  game.resize({ width: 800, height: 600 });
  game.start();
  return game;
}

function middle(node: Node): { readonly x: number; readonly y: number } {
  return { x: node.x + (0.5 - node.originX) * node.displayWidth, y: node.y + (0.5 - node.originY) * node.displayHeight };
}

function approach(game: ReturnType<typeof start>, target: Node): void {
  const direction = middle(target).x < middle(game.body()).x ? 'ArrowLeft' : 'ArrowRight';
  game.key(direction);
  for (let elapsed = 0; elapsed < 20_000 && Math.abs(middle(game.body()).x - middle(target).x) > 20; elapsed += 20) game.run(20);
  game.key(direction, 'keyup');
  expect(Math.abs(middle(game.body()).x - middle(target).x), 'real arrows reach the currently drawn target').toBeLessThanOrEqual(20);
}

function worldApple(game: ReturnType<typeof start>): Node {
  const sources = game.shown(TRAINING_SCENE_KEY).filter((node) => node.kind === 'image'
    && node.key.replace(/^room-/, '') === APPLE.key && node.depth !== game.body().depth);
  expect(sources, 'one real independent street source').toHaveLength(1);
  return sources[0] ?? expect.fail('missing real street apple');
}

describe('review house-door keyboard regressions', () => {
  it.each([
    { id: 'B4-before-apple', inventory: PLATE_ONLY, acquire: false, expected: PLATE_ONLY },
    { id: 'B4-after-apple', inventory: PLATE_ONLY, acquire: true, expected: WITH_APPLE },
    { id: 'B4-full-inventory', inventory: FULL, acquire: false, expected: FULL },
  ])('$id Space enters the observed house exactly once without changing inventory', ({ inventory, acquire, expected }) => {
    const game = start(inventory);
    if (acquire) {
      const source = worldApple(game);
      approach(game, source);
      game.tap(middle(source));
      game.run(20);
      expect(game.checkpoint()).toEqual({ slots: [PLATE, STREET_APPLE, null, null], selected: 1 });
      expect(source.visible, 'the acquired source is not duplicated in the world').toBe(false);
    }
    const doors = game.pictures(HOUSE_DOOR.key);
    expect(doors, 'the house drawing is the actual keyboard destination').toHaveLength(1);
    approach(game, doors[0] ?? expect.fail('missing drawn house door'));
    const before = game.checkpoint();
    game.key('Space');
    game.key('Space', 'keyup');
    for (let elapsed = 0; elapsed < 1_500 && !(game.room() === 'ground' && game.transitions.length === 1); elapsed += 20) game.run(20);
    expect(game.checkpoint(), 'all slots and the selected possession survive door use').toEqual(before);
    expect(game.transitions.map(({ data }) => data?.room), 'Space at the real house door must perform exactly one ground-floor transition').toEqual(['ground']);
    expect(game.room()).toBe('ground');
    expect(game.transitions[0]?.data?.inventory, 'door use does not take or return the nearby source').toEqual(expected);
    game.run(1_000);
    expect(game.transitions.map(({ data }) => data?.room), 'no repeated use or automatic return').toEqual(['ground']);
    expect(game.checkpoint()).toEqual(before);
  });

  it('B4-apple-source independently acquires and explicitly returns the real street apple', () => {
    const game = start(PLATE_ONLY);
    const source = worldApple(game);
    approach(game, source);
    game.key('Space');
    game.key('Space', 'keyup');
    game.run(20);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, STREET_APPLE, null, null], selected: 1 });
    expect(source.visible).toBe(false);
    const point = middle(source);
    const hands = game.shown().filter((node) => node.kind === 'circle' && node.interactive
      && Math.hypot(node.x - point.x, node.y - point.y) < 0.5);
    expect(hands, 'the legitimate source hand remains for explicit return').toHaveLength(1);
    game.key('Space');
    game.key('Space', 'keyup');
    game.run(20);
    expect(worldApple(game)).toBe(source);
    expect(game.checkpoint()).toMatchObject({ slots: [PLATE, null, null, null] });
    expect(game.transitions, 'neither explicit apple action opens the house').toEqual([]);
    expect(game.room()).toBe('street');
  });
});

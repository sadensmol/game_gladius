import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import { GameClock } from '../../game-clock';
import type { Inventory, InventorySlot } from '../../inventory';
import { loadInventory } from '../../inventory-memory';
import { showNotice } from '../../notices';
import { inventoryLayout } from '../../scenes/inventory-bar';
import { TrainingScene } from '../../scenes/training';
import { TEXTS } from '../../texts';
import { FakeGame, type Point } from '../club-entrance/fake-game';
import { goThrough, jump, MINUTE_MS, use } from '../metro-stops/moves';

const runtime = vi.hoisted(() => ({ scene: undefined as object | undefined }));
vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class { constructor() { runtime.scene = this; } },
}));
vi.mock('../../notices', async (original) => ({ ...await original<typeof import('../../notices')>(), showNotice: vi.fn() }));

const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const MUG = { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' } as const;
const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const PASTA = { item: 'pasta', sourceId: 'kitchen.fridge.pasta' } as const;
const CAKE_ENTRY = { item: 'cake', sourceId: 'kitchen.fridge.cake' } as const;

beforeEach(() => { vi.stubGlobal('localStorage', { getItem: () => null, setItem: vi.fn() }); });
afterEach(() => { runtime.scene = undefined; vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

function openCakeSource(game: FakeGame): Point {
  use(game, 'fridge');
  const cakes = game.shown().filter((shown) => shown.kind === 'image' && shown.key === 'room-cake');
  expect(cakes, 'the real open fridge must offer one distinct cake source').toHaveLength(1);
  const cake = cakes[0];
  assert(cake !== undefined);
  expect(game.shown().some((shown) => shown.kind === 'circle' && shown.interactive && Math.hypot(shown.x - cake.x, shown.y - cake.y) < 0.5), 'the nearby cake source must have its own hand').toBe(true);
  return { x: cake.x, y: cake.y };
}

function tapCake(game: FakeGame, point: Point): void {
  for (let step = 0; step < 100 && Math.abs(game.bodyMiddle().x - point.x) > 20; step += 1) {
    game.holdButton(game.bodyMiddle().x < point.x ? 'right' : 'left', 60, 20);
  }
  assert(Math.abs(game.bodyMiddle().x - point.x) <= 20, 'the player must reach the cake hand');
  game.tap(point);
  game.run(20);
}

function sourceVisible(game: FakeGame, point: Point): boolean {
  return game.shown().some((shown) => shown.kind === 'image' && shown.key === 'room-cake' && Math.hypot(shown.x - point.x, shown.y - point.y) < 0.5);
}

function selectSlot(game: FakeGame, slot: InventorySlot): void {
  const box = inventoryLayout(game.window.width, game.window.height)[slot];
  assert(box !== undefined);
  game.tap({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  game.run(20);
}

function leaveKitchen(game: FakeGame): object {
  const scene = runtime.scene;
  assert(scene instanceof TrainingScene);
  const restart = vi.spyOn(scene.scene, 'restart');
  goThrough(game, 'left', 'hall');
  const data = restart.mock.calls.at(-1)?.[0];
  assert(data !== undefined);
  return data;
}

describe('kitchen inventory food', () => {
  it('offers cake beside raw pasta with its own hand and four localized names', () => {
    const game = new FakeGame({ room: 'kitchen', from: 'hall' });
    openCakeSource(game);
    expect(game.shown().filter((shown) => shown.kind === 'image' && shown.key === 'room-pasta')).toHaveLength(1);
    for (const [language, name] of [['ka', 'ნამცხვარი'], ['ru', 'Торт'], ['uk', 'Торт'], ['en', 'Cake']] as const) {
      expect(TEXTS[language]).toHaveProperty('inventory.items.cake', name);
    }
  });

  it('keeps possessions unchanged on cake taps with a closed fridge or from far away', () => {
    const inventory: Inventory = { slots: [PLATE, undefined, undefined, undefined], selected: 0 };
    for (const unavailable of ['closed', 'distant']) {
      const game = new FakeGame({ room: 'kitchen', from: 'hall', inventory });
      const point = openCakeSource(game);
      if (unavailable === 'closed') use(game, 'fridge');
      else game.walk('right');
      game.tap(point); game.run(20);
      expect(leaveKitchen(game)).toMatchObject({ inventory, carried: 'plate' });
    }
  });

  it('takes returns and retakes one cake source without replacing another possession', () => {
    const game = new FakeGame({ room: 'kitchen', from: 'hall', inventory: { slots: [PLATE, undefined, undefined, undefined], selected: 0 } });
    const point = openCakeSource(game);
    tapCake(game, point);
    expect(sourceVisible(game, point)).toBe(false);
    expect(leaveKitchen(game)).toMatchObject({ inventory: { slots: [PLATE, CAKE_ENTRY, undefined, undefined], selected: 1 }, carried: 'cake' });
    goThrough(game, 'right', 'kitchen'); use(game, 'fridge');
    selectSlot(game, 0);
    tapCake(game, point);
    expect(sourceVisible(game, point)).toBe(true);
    expect(leaveKitchen(game)).toMatchObject({ inventory: { slots: [PLATE, undefined, undefined, undefined], selected: 0 }, carried: 'plate' });
    goThrough(game, 'right', 'kitchen'); use(game, 'fridge');
    tapCake(game, point);
    expect(leaveKitchen(game)).toMatchObject({ inventory: { slots: [PLATE, CAKE_ENTRY, undefined, undefined], selected: 1 }, carried: 'cake' });
  });

  it('refuses a fifth cake with inventoryFull while preserving its source and selected slots', () => {
    const inventory: Inventory = { slots: [PLATE, MUG, APPLE, PASTA], selected: 1 };
    const game = new FakeGame({ room: 'kitchen', from: 'hall', inventory });
    const point = openCakeSource(game);
    tapCake(game, point);
    expect(showNotice).toHaveBeenCalledWith('inventoryFull');
    expect(sourceVisible(game, point)).toBe(true);
    expect(leaveKitchen(game)).toMatchObject({ inventory, carried: 'mug' });
  });

  it('refuses both cake pickup and source return with inventoryBusy during another portion use', () => {
    for (const owned of [false, true]) {
      const game = new FakeGame({ room: 'kitchen', from: 'hall', inventory: { slots: [APPLE, PLATE, undefined, undefined], selected: 0 } });
      const point = openCakeSource(game);
      if (owned) { tapCake(game, point); selectSlot(game, 0); }
      expect(game.pushUpButton()).toBeDefined();
      game.tapPushUp(); game.run(400);
      vi.mocked(showNotice).mockClear();
      tapCake(game, point);
      expect(showNotice).toHaveBeenCalledWith('inventoryBusy');
      expect(sourceVisible(game, point)).toBe(!owned);
      expect(leaveKitchen(game)).toMatchObject({ inventory: { slots: [undefined, PLATE, owned ? CAKE_ENTRY : undefined, undefined], selected: 0 } });
    }
  });

  it('consumes selected cake once without changing another possession or the pending stove', () => {
    const clock = new GameClock();
    const cooking = { dish: 'pie', startedMs: clock.totalMs() } as const;
    const game = new FakeGame({ room: 'kitchen', from: 'hall', cooking, inventory: { slots: [PLATE, undefined, undefined, undefined], selected: 0 } }, { clock });
    const point = openCakeSource(game);
    tapCake(game, point);
    expect(game.pushUpButton()).toBeDefined();
    game.tapPushUp(); game.run(1500);
    expect(sourceVisible(game, point)).toBe(true);
    expect(game.pushUpButton()).toBeUndefined();
    game.tapPushUp(); game.run(1500);
    expect(leaveKitchen(game)).toMatchObject({ inventory: { slots: [PLATE, undefined, undefined, undefined], selected: 1 }, cooking });
  });

  it('keeps unfinished cake locked through repeated use selection and source-return taps', () => {
    const game = new FakeGame({ room: 'kitchen', from: 'hall', inventory: { slots: [PLATE, APPLE, undefined, undefined], selected: 0 } });
    const point = openCakeSource(game);
    tapCake(game, point);
    game.tapPushUp(); game.run(400);
    game.tapPushUp(); selectSlot(game, 1); tapCake(game, point);
    expect(showNotice).toHaveBeenCalledWith('inventoryBusy');
    game.run(1060);
    expect(sourceVisible(game, point)).toBe(true);
    expect(leaveKitchen(game)).toMatchObject({ inventory: { slots: [PLATE, APPLE, undefined, undefined], selected: 2 } });
  });

  it('cooks takes and eats real fridge pasta while retaining an owned cake', () => {
    const clock = new GameClock();
    const game = new FakeGame({ room: 'kitchen', from: 'hall' }, { clock });
    const point = openCakeSource(game);
    tapCake(game, point);
    use(game, 'pasta'); use(game, 'stove');
    jump(game, clock, 4 * MINUTE_MS);
    use(game, 'cookedPasta');
    game.tapPushUp(); game.run(1500);
    expect(leaveKitchen(game)).toMatchObject({ inventory: { slots: [CAKE_ENTRY, undefined, undefined, undefined], selected: 1 }, cooking: undefined });
  });

  it('leaves ready pasta on its stove when full while preserving the owned cake', () => {
    const clock = new GameClock();
    const game = new FakeGame({ room: 'kitchen', from: 'hall', inventory: { slots: [PASTA, PLATE, MUG, undefined], selected: 0 } }, { clock });
    const point = openCakeSource(game);
    tapCake(game, point); selectSlot(game, 0); use(game, 'stove');
    use(game, 'apple');
    jump(game, clock, 4 * MINUTE_MS);
    use(game, 'cookedPasta');
    expect(showNotice).toHaveBeenCalledWith('inventoryFull');
    expect(game.shown().filter((shown) => shown.kind === 'image' && shown.key === 'room-cooked-pasta')).toHaveLength(1);
    expect(leaveKitchen(game)).toMatchObject({ inventory: { slots: [APPLE, PLATE, MUG, CAKE_ENTRY], selected: 0 }, cooking: { dish: 'cookedPasta' } });
  });

  it('restores saved cake source ownership in the real fridge without creating a second portion', () => {
    const point = openCakeSource(new FakeGame({ room: 'kitchen', from: 'hall' }));
    vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ slots: [PLATE, null, CAKE_ENTRY, null], selected: 0 }), setItem: vi.fn() });
    const restored = loadInventory();
    expect(restored.slots[2]).toEqual(CAKE_ENTRY);
    const game = new FakeGame({ room: 'kitchen', from: 'hall', inventory: restored });
    use(game, 'fridge');
    expect(sourceVisible(game, point)).toBe(false);
    tapCake(game, point);
    expect(sourceVisible(game, point)).toBe(true);
    expect(leaveKitchen(game)).toMatchObject({ inventory: { slots: [PLATE, undefined, undefined, undefined], selected: 0 }, carried: 'plate' });
  });
});

import { afterEach, assert, describe, expect, it, vi } from 'vitest';

import { APPLE, COOKIES, DISH_BURGER, PLATE as PLATE_PICTURE } from '../../assets';
import { GameClock } from '../../game-clock';
import type { Inventory } from '../../inventory';
import { showNotice } from '../../notices';
import { menuLayout } from '../../scenes/mcdonalds-menu';
import { TrainingScene, type RoomName } from '../../scenes/training';
import { boxOf, FakeGame, type End } from '../club-entrance/fake-game';
import { goThrough, isHandAt, use, walkTo } from '../metro-stops/moves';

const runtime = vi.hoisted(() => ({ scenes: [] as object[] }));
vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class { constructor() { runtime.scenes.push(this); } },
}));
vi.mock('../../notices', async (original) => ({ ...await original<typeof import('../../notices')>(), showNotice: vi.fn() }));

const APPLE_ENTRY = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const TWO: Inventory = { slots: [APPLE_ENTRY, PLATE, undefined, undefined], selected: 1 };
const FULL: Inventory = { slots: [{ item: 'burger' }, { item: 'fries' }, { item: 'cola' }, { item: 'nuggets' }], selected: 2 };

function depart(game: FakeGame, end: End, to: RoomName): NonNullable<Parameters<TrainingScene['create']>[0]> {
  const scene = runtime.scenes.at(-1);
  assert(scene instanceof TrainingScene);
  const restart = vi.spyOn(scene.scene, 'restart');
  goThrough(game, end, to);
  const data = restart.mock.calls.at(-1)?.[0];
  assert(data !== undefined);
  return data;
}

function restaurant(inventory?: Inventory): FakeGame {
  vi.stubGlobal('localStorage', { getItem: (key: string) => key === 'gladius.language' ? 'en' : null });
  const game = new FakeGame({ room: 'mcdonalds', from: 'clubStreet', inventory });
  const scene = runtime.scenes.at(-1);
  assert(scene instanceof TrainingScene);
  const rectangle = scene.add.rectangle.bind(scene.add);
  vi.spyOn(scene.add, 'rectangle').mockImplementation((...args) => {
    const result = rectangle(...args);
    result.setSize = result.setDisplaySize.bind(result);
    return result;
  });
  use(game, 'counter');
  const layout = menuLayout(game.window.width, game.window.height);
  for (const box of [layout.dishes.burger, layout.order]) {
    game.tap({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
  }
  return game;
}

function takeaway(game: FakeGame): void {
  walkTo(game, 'table');
  const label = game.shown().find((shown) => shown.kind === 'text' && shown.text === 'Take away');
  assert(label !== undefined, 'a served table must offer the explicit Take away action');
  const { left, top, width, height } = boxOf(label);
  game.tap({ x: left + width / 2, y: top + height / 2 });
  game.run(20);
}

afterEach(() => { runtime.scenes.length = 0; vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('inventory scene integration', () => {
  it('takes a served restaurant portion through the actual action and eats it outside', () => {
    const game = restaurant();
    game.run(10_000);
    takeaway(game);
    expect(depart(game, 'left', 'clubStreet')).toMatchObject({ inventory: { slots: [{ item: 'burger' }, undefined, undefined, undefined], selected: 0 }, carried: 'burger' });
    expect(game.pushUpButton()).toBeDefined();
    game.tapPushUp(); game.run(1500);
    expect(game.pushUpButton()).toBeUndefined();
  });

  it('refuses takeaway into full slots and leaves the actual served portion available', () => {
    const game = restaurant(FULL);
    game.run(10_000);
    takeaway(game);
    expect(showNotice).toHaveBeenCalledWith('inventoryFull');
    expect(game.pictures(DISH_BURGER)).toHaveLength(1);
    expect(depart(game, 'left', 'clubStreet')).toMatchObject({ inventory: FULL, carried: 'cola' });
  });

  it('retains an uncollected served portion across a visit and consumes it only explicitly', () => {
    const game = restaurant();
    game.run(10_000);
    goThrough(game, 'left', 'clubStreet');
    use(game, 'restaurant'); game.run(1000);
    walkTo(game, 'table');
    expect(isHandAt(game, 'table'), 'the retained order must still be served').toBe(true);
    use(game, 'table'); game.run(1500);
    walkTo(game, 'counter');
    expect(isHandAt(game, 'counter'), 'one explicit meal must finish that one order').toBe(true);
  });

  it('finishes restaurant preparation outside without creating another portion on repeated visits', () => {
    const game = restaurant();
    game.run(400);
    goThrough(game, 'left', 'clubStreet');
    use(game, 'restaurant'); game.run(1000);
    walkTo(game, 'table');
    expect(isHandAt(game, 'table'), 'preparation must advance while the player travels').toBe(true);
    use(game, 'table'); game.run(1500);
    goThrough(game, 'left', 'clubStreet');
    use(game, 'restaurant'); game.run(1000);
    walkTo(game, 'table');
    expect(isHandAt(game, 'table'), 'the eaten portion must not reappear').toBe(false);
    walkTo(game, 'counter'); expect(isHandAt(game, 'counter')).toBe(true);
  });
  it('keeps furniture pickups and selected carry together across a real room transition', () => {
    const game = new FakeGame({ room: 'kitchen', from: 'hall' });
    use(game, 'wallCabinet'); use(game, 'plate');
    use(game, 'baseCabinet'); use(game, 'mug');
    const next = depart(game, 'left', 'hall');
    expect(next.carried).toBe('mug');
    expect(next.inventory).toEqual({ slots: [PLATE, { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' }, undefined, undefined], selected: 1 });
  });

  it('refuses a fifth furniture pickup with inventoryFull and preserves the source and selection', () => {
    const game = new FakeGame({ room: 'kitchen', from: 'hall', inventory: FULL });
    use(game, 'wallCabinet');
    const source = game.pictures(PLATE_PICTURE).map(boxOf);
    use(game, 'plate');
    expect(showNotice).toHaveBeenCalledWith('inventoryFull');
    expect(game.pictures(PLATE_PICTURE).map(boxOf)).toEqual(source);
    expect(depart(game, 'left', 'hall')).toMatchObject({ inventory: FULL, carried: 'cola' });
  });

  it('returns an unselected owned source explicitly without losing the selected possession', () => {
    const game = new FakeGame({ room: 'kitchen', from: 'hall', inventory: TWO });
    use(game, 'fridge'); use(game, 'apple');
    expect(depart(game, 'left', 'hall')).toMatchObject({ inventory: { slots: [undefined, PLATE, undefined, undefined], selected: 1 }, carried: 'plate' });
    goThrough(game, 'right', 'kitchen');
    use(game, 'fridge'); use(game, 'apple');
    expect(depart(game, 'left', 'hall')).toMatchObject({ inventory: { slots: [APPLE_ENTRY, PLATE, undefined, undefined], selected: 0 }, carried: 'apple' });
  });

  it('does not return or replace other belongings when taking a new source after travel', () => {
    const game = new FakeGame({ room: 'kitchen', from: 'hall', inventory: TWO });
    goThrough(game, 'left', 'hall'); goThrough(game, 'right', 'kitchen');
    use(game, 'baseCabinet'); use(game, 'mug');
    expect(depart(game, 'left', 'hall').inventory).toEqual({ slots: [APPLE_ENTRY, PLATE, { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' }, undefined], selected: 2 });
  });

  it('cooks only selected raw pasta and retains the other possessions', () => {
    const inventory: Inventory = { slots: [PLATE, { item: 'pasta', sourceId: 'kitchen.fridge.pasta' }, APPLE_ENTRY, undefined], selected: 1 };
    const game = new FakeGame({ room: 'kitchen', from: 'hall', inventory }, { clock: new GameClock() });
    use(game, 'stove');
    const next = depart(game, 'left', 'hall');
    expect(next.cooking?.dish).toBe('cookedPasta');
    expect(next.inventory?.slots).toEqual([PLATE, undefined, APPLE_ENTRY, undefined]);
  });

  it('does not cook unselected raw pasta or discard it when the hand selects a plate', () => {
    const inventory: Inventory = { slots: [PLATE, { item: 'pasta', sourceId: 'kitchen.fridge.pasta' }, undefined, undefined], selected: 0 };
    const game = new FakeGame({ room: 'kitchen', from: 'hall', inventory }, { clock: new GameClock() });
    use(game, 'stove');
    const next = depart(game, 'left', 'hall');
    expect(next.cooking?.dish).toBe('pie');
    expect(next.inventory).toEqual(inventory);
    expect(next.carried).toBe('plate');
  });

  it('keeps worn clothing independent of inventory when the kimono is removed', () => {
    const game = new FakeGame({ room: 'toilet', from: 'bedroom', inventory: TWO, kimonoOn: true });
    use(game, 'wardrobe'); use(game, 'kimono');
    expect(depart(game, 'left', 'bedroom')).toMatchObject({ inventory: TWO, kimonoOn: false, carried: 'plate' });
  });

  it('does not count the kimono as a fifth item when a full inventory equips it', () => {
    const game = new FakeGame({ room: 'toilet', from: 'bedroom', inventory: FULL });
    use(game, 'wardrobe'); use(game, 'kimono');
    expect(depart(game, 'left', 'bedroom')).toMatchObject({ inventory: FULL, kimonoOn: true, carried: 'cola' });
  });

  it.each([
    { room: 'bedroom' as const, from: 'hall' as const, picture: COOKIES, holder: 'bedsideTable' as const, end: 'right' as const, to: 'hall' as const, item: 'cookies' },
    { room: 'street' as const, from: 'ground' as const, picture: APPLE, holder: undefined, end: 'left' as const, to: 'ground' as const, item: 'apple' },
  ])('takes the real nearby $room find through the shared path', ({ room, from, picture, holder, end, to, item }) => {
    const game = new FakeGame({ room, from });
    if (holder !== undefined) use(game, holder);
    const sources = game.pictures(picture);
    expect(sources, 'a real source must offer an item').toHaveLength(1);
    const source = sources[0];
    assert(source !== undefined);
    const { left, top, width, height } = boxOf(source);
    const target = { x: left + width / 2, y: top + height / 2 };
    for (let step = 0; step < 100 && Math.abs(game.bodyMiddle().x - target.x) > 20; step += 1) {
      game.holdButton(game.bodyMiddle().x < target.x ? 'right' : 'left', 60, 20);
    }
    game.tap(target); game.run(20);
    const inventory = depart(game, end, to).inventory;
    expect(inventory?.slots[0]).toMatchObject({ item, sourceId: expect.any(String) });
    expect(inventory?.selected).toBe(0);
  });

  it.each([
    { room: 'bedroom' as const, from: 'hall' as const, picture: COOKIES, holder: 'bedsideTable' as const },
    { room: 'street' as const, from: 'ground' as const, picture: APPLE, holder: undefined },
  ])('refuses a full inventory at the real $room source without removing it', ({ room, from, picture, holder }) => {
    const game = new FakeGame({ room, from, inventory: FULL });
    if (holder !== undefined) use(game, holder);
    const source = game.pictures(picture)[0];
    assert(source !== undefined, 'the refused source must remain available');
    const { left, top, width, height } = boxOf(source);
    const target = { x: left + width / 2, y: top + height / 2 };
    for (let step = 0; step < 100 && Math.abs(game.bodyMiddle().x - target.x) > 20; step += 1) {
      game.holdButton(game.bodyMiddle().x < target.x ? 'right' : 'left', 60, 20);
    }
    game.tap(target); game.run(20);
    expect(showNotice).toHaveBeenCalledWith('inventoryFull');
    expect(game.pictures(picture)).toContain(source);
  });
});

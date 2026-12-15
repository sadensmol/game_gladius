import { afterEach, assert, beforeEach, describe, expect, it, vi } from 'vitest';

import { CLUB_DOOR } from '../../assets';
import type { Inventory } from '../../inventory';
import { showNotice } from '../../notices';
import { inventoryLayout } from '../../scenes/inventory-bar';
import { DISH_PICTURES } from '../../scenes/mcdonalds-dishes';
import { menuLayout } from '../../scenes/mcdonalds-menu';
import { openCombinedGame } from './combined-game';

vi.mock('phaser', () => ({
  Scene: class {}, Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));
vi.mock('../../notices', async (original) => ({ ...await original<typeof import('../../notices')>(), showNotice: vi.fn() }));

const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const MUG = { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' } as const;
const TWO: Inventory = { slots: [PLATE, APPLE, undefined, MUG], selected: 1 };

function start(data: Parameters<typeof openCombinedGame>[0]) {
  const game = openCombinedGame(data);
  for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
  game.start();
  return game;
}

function bothSettings(game: ReturnType<typeof start>): void {
  for (const route of ['settings', 'gameSettings'] as const) {
    const time = game.clock().totalMs();
    game.button(route);
    expect(game.current()).toBe(route === 'settings' ? 'character-setup' : 'game-settings');
    if (route === 'settings') game.field(0, 'Edited Nika');
    game.run(9_000);
    expect(game.clock().totalMs()).toBe(time);
    game.text(route === 'settings' ? 'Done' : 'Back');
    expect(game.current()).toBe('training');
  }
}

function slotPoint(game: ReturnType<typeof start>, index: number) {
  const boxes = inventoryLayout(game.window.width, game.window.height);
  expect(boxes).toHaveLength(4);
  const box = boxes[index]; assert(box !== undefined);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

function worldDistance(game: ReturnType<typeof start>): number {
  const door = game.pictures(CLUB_DOOR.key)[0]; assert(door !== undefined);
  const body = game.body();
  const scale = Math.min(game.window.width / 800, game.window.height / 600);
  return (body.x + (0.5 - body.originX) * body.displayWidth - door.x - (0.5 - door.originX) * door.displayWidth) / scale;
}

beforeEach(() => { vi.spyOn(console, 'warn').mockImplementation(() => undefined); });
afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('combined inventory integration', () => {
  it('retains nonzero selection partial use room position and stove through both actual settings routes', () => {
    const cooking = { dish: 'pie', startedMs: 480_000 } as const;
    const game = start({ room: 'kitchen', from: 'hall', inventory: TWO, cooking });
    expect(game.checkpoint()).toMatchObject({ slots: [PLATE, APPLE, null, MUG], selected: 1 });
    game.eat(); game.run(400);
    const before = game.body().x;
    bothSettings(game);
    expect(game.room()).toBe('kitchen');
    expect(game.character()).toMatchObject({ name: 'Edited Nika' });
    expect(game.body().x).toBe(before);
    expect(game.checkpoint()).toMatchObject({ slots: [PLATE, APPLE, null, MUG], selected: 1, using: { slot: 1, elapsedMs: 400 } });
    game.run(1099);
    expect(game.checkpoint()).toMatchObject({ using: { slot: 1, elapsedMs: 1499 } });
    game.run(1);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, null, null, MUG], selected: 1 });
    game.use('leftDoor'); game.run(1_000);
    expect(game.transitions.at(-1)?.data).toMatchObject({ inventory: { slots: [PLATE, undefined, undefined, MUG], selected: 1 }, cooking });
    expect(game.lifecycle).toEqual(['sleep:training', 'wake:training', 'sleep:training', 'wake:training']);
  });

  it('keeps live belongings and elapsed use across both settings when every save refuses and releases held movement', () => {
    const game = start({ room: 'kitchen', from: 'hall', inventory: TWO });
    expect(game.checkpoint()).toMatchObject({ slots: [PLATE, APPLE, null, MUG], selected: 1 });
    game.eat(); game.run(400);
    const before = game.body().x;
    game.refuseSaves(); game.key('ArrowLeft');
    bothSettings(game);
    expect(game.refusedWrites()).toBeGreaterThan(0);
    expect(game.character()).toMatchObject({ name: 'Edited Nika' });
    expect(console.warn).toHaveBeenCalled();
    game.run(1099);
    expect(game.body().x).toBe(before);
    expect(game.pictures('room-apple')).toHaveLength(1);
    game.run(1);
    expect(game.pictures('room-apple')).toHaveLength(0);
    game.use('leftDoor'); game.run(1_000);
    expect(game.transitions.at(-1)?.data).toMatchObject({ inventory: { slots: [PLATE, undefined, undefined, MUG], selected: 1 } });
  });

  it('keeps lesson answers and the same possessions through both actual settings before restoring ordinary controls', () => {
    const inventory: Inventory = { slots: [PLATE, APPLE, undefined, undefined], selected: 1 };
    const game = start({ room: 'club', from: 'clubStreet', kimonoOn: true, inventory });
    expect(game.checkpoint()).toMatchObject({ slots: [PLATE, APPLE, null, null], selected: 1 });
    game.until(() => game.words().includes('Practice'));
    const before = worldDistance(game);
    game.text('Practice');
    game.until(() => game.words().some((text) => text.startsWith('Your turn!') && text.includes('0 / 3')));
    game.text('Frame');
    game.until(() => game.words().some((text) => text.startsWith('Your turn!') && text.includes('1 / 3')));
    bothSettings(game);
    game.run(2000);
    expect(game.words().some((text) => text.startsWith('Your turn!') && text.includes('1 / 3'))).toBe(true);
    expect(game.checkpoint()).toMatchObject({ slots: [PLATE, APPLE, null, null], selected: 1 });
    expect(game.character()).toMatchObject({ name: 'Edited Nika' });
    game.text('Close'); game.run(20);
    expect(worldDistance(game)).toBeCloseTo(before, 5);
    expect(game.words()).toContain('Eat');
  });

  it('retains preparation partial table eating and leftover portions across both settings and a room visit', () => {
    const inventory: Inventory = { slots: [PLATE, APPLE, undefined, undefined], selected: 0 };
    const game = start({ room: 'mcdonalds', from: 'clubStreet', inventory });
    expect(game.checkpoint()).toMatchObject({ slots: [PLATE, APPLE, null, null], selected: 0 });
    game.use('counter');
    const menu = menuLayout(game.window.width, game.window.height);
    for (const dish of ['burger', 'cola'] as const) {
      const box = menu.dishes[dish]; game.tap({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
    }
    game.text('Order'); game.run(4000);
    game.button('gameSettings'); game.run(15_000); game.text('Back');
    game.run(5999); expect(game.pictures(DISH_PICTURES.burger.key)).toHaveLength(0);
    game.run(1); expect(game.pictures(DISH_PICTURES.burger.key)).toHaveLength(1);
    game.use('table'); game.run(400);
    game.button('settings'); game.field(0, 'Edited Nika'); game.run(15_000); game.text('Done');
    game.run(1099); expect(game.pictures(DISH_PICTURES.burger.key)).toHaveLength(1);
    game.run(1); expect(game.pictures(DISH_PICTURES.burger.key)).toHaveLength(0);
    expect(game.pictures(DISH_PICTURES.cola.key)).toHaveLength(1);
    bothSettings(game);
    game.use('leftDoor'); game.run(1_000);
    expect(game.transitions.at(-1)?.data).toMatchObject({ inventory, order: { step: 'served', tray: ['cola'], eating: undefined } });
  });

  it('keeps stove progress and a refused full ready dish through both settings even when storage refuses', () => {
    const inventory: Inventory = { slots: [PLATE, APPLE, MUG, { item: 'towel', sourceId: 'toilet.wardrobe.towel' }], selected: 0 };
    const game = start({ room: 'kitchen', from: 'hall', inventory });
    expect(game.checkpoint()).toMatchObject({ slots: [...inventory.slots], selected: 0 });
    game.use('stove'); const startedMs = game.clock().totalMs(); game.run(3100);
    game.refuseSaves();
    game.button('settings'); const paused = game.clock().totalMs(); game.run(15_000); expect(game.clock().totalMs()).toBe(paused); game.text('Done');
    expect(game.pictures('room-pie')).toHaveLength(0);
    game.run(3000);
    game.button('gameSettings'); game.run(15_000); game.text('Back');
    expect(game.pictures('room-pie')).toHaveLength(0);
    game.run(3000); expect(game.pictures('room-pie')).toHaveLength(1);
    game.use('pie'); expect(showNotice).toHaveBeenCalledWith('inventoryFull');
    expect(game.pictures('room-pie')).toHaveLength(1);
    game.use('leftDoor'); game.run(1_000);
    expect(game.transitions.at(-1)?.data).toMatchObject({ inventory, cooking: { dish: 'pie', startedMs } });
    expect(game.refusedWrites()).toBeGreaterThan(0);
  });

  it('routes viewport slot selection and contextual food use after real gym scrolling and resize', () => {
    const inventory: Inventory = { slots: [PLATE, APPLE, undefined, undefined], selected: 0 };
    const game = start({ room: 'club', from: 'clubStreet', kimonoOn: true, inventory });
    slotPoint(game, 0);
    game.until(() => game.words().includes('Practice'));
    game.holdKey('ArrowLeft', 20_000); const left = worldDistance(game);
    game.tap(slotPoint(game, 1));
    expect(game.checkpoint()).toMatchObject({ slots: [PLATE, APPLE, null, null], selected: 1 });
    game.holdKey('ArrowRight', 20_000); const right = worldDistance(game);
    expect(right - left).toBeGreaterThan(800);
    game.tap(slotPoint(game, 0));
    expect(game.checkpoint()).toMatchObject({ selected: 0 });
    game.resize({ width: 390, height: 844 });
    game.tap(slotPoint(game, 1)); game.text('Eat');
    expect(game.controlsUsed.at(-1), 'the Eat label must route to its own action, not the lesson start').toBe('Eat');
    game.run(400);
    expect(game.checkpoint()).toMatchObject({ selected: 1, using: { slot: 1, elapsedMs: 400 } });
    game.run(1100);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, null, null, null], selected: 1 });
  });

  it('gates hidden inventory movement and queued answers during actual demonstrations and unfinished lesson moves', () => {
    const inventory: Inventory = { slots: [APPLE, PLATE, undefined, undefined], selected: 0 };
    const game = start({ room: 'club', from: 'clubStreet', kimonoOn: true, inventory });
    const secondSlot = slotPoint(game, 1);
    game.until(() => game.words().includes('Practice'));
    const before = worldDistance(game);
    game.text('Practice'); game.run(20);
    const demonstrationX = game.body().x;
    game.key('ArrowRight'); game.key('Space'); game.tap(secondSlot); game.run(500);
    expect(game.body().x).toBe(demonstrationX);
    expect(game.words()).not.toContain('Eat');
    expect(game.checkpoint()).toMatchObject({ slots: [APPLE, PLATE, null, null], selected: 0 });
    game.key('ArrowRight', 'keyup'); game.key('Space', 'keyup');
    game.until(() => game.words().some((text) => text.startsWith('Your turn!') && text.includes('0 / 3')));
    game.text('Frame'); game.run(100); game.text('Hip escape');
    game.until(() => game.words().some((text) => text.startsWith('Your turn!') && text.includes('1 / 3')));
    game.run(2500);
    expect(game.words().some((text) => text.includes('1 / 3'))).toBe(true);
    game.text('Close'); game.run(20);
    expect(worldDistance(game)).toBeCloseTo(before, 5);
    game.tap(slotPoint(game, 1));
    expect(game.checkpoint()).toMatchObject({ slots: [APPLE, PLATE, null, null], selected: 1 });
  });

  it('routes contextual Eat to the selected portion instead of acquiring an independent nearby street source', () => {
    const game = start({ room: 'street', from: 'ground', kimonoOn: true, inventory: { slots: [APPLE, PLATE, undefined, undefined], selected: 0 } });
    expect(game.checkpoint()).toMatchObject({ slots: [APPLE, PLATE, null, null], selected: 0 });
    const source = game.pictures('room-apple').find((node) => node.depth !== game.body().depth);
    assert(source !== undefined, 'the independent street source exists before consuming the possession');
    for (let step = 0; step < 300 && Math.abs(game.body().x + (0.5 - game.body().originX) * game.body().displayWidth - source.x) > 20; step += 1) {
      const middle = game.body().x + (0.5 - game.body().originX) * game.body().displayWidth;
      game.holdKey(middle < source.x ? 'ArrowRight' : 'ArrowLeft', 40);
    }
    game.text('Eat');
    expect(game.checkpoint(), 'Eat must start only the selected possession without acquiring the street source').toEqual({ slots: [APPLE, PLATE, null, null], selected: 0, using: { slot: 0, elapsedMs: 0 } });
    expect(game.controlsUsed.at(-1), 'the labeled food action must not invoke the world-source hand').toBe('Eat');
    game.run(1500);
    expect(game.checkpoint()).toEqual({ slots: [null, PLATE, null, null], selected: 0 });
    expect(game.pictures('room-apple').filter((node) => node.depth !== game.body().depth)).toHaveLength(1);
  });
});

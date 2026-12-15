import { afterEach, assert, describe, expect, it, vi } from 'vitest';

import type { Inventory } from '../../inventory';
import { showNotice } from '../../notices';
import { inventoryLayout } from '../../scenes/inventory-bar';
import { STORED_PARTS } from '../../scenes/storage';
import { handPlace } from '../../scenes/training';
import { TEXTS } from '../../texts';
import { openCombinedGame } from '../inventory/combined-game';

vi.mock('phaser', () => ({
  Scene: class {}, Scale: { Events: { RESIZE: 'resize' } }, Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.max(min, Math.min(max, value)) },
}));
vi.mock('../../notices', async (original) => ({ ...await original<typeof import('../../notices')>(), showNotice: vi.fn() }));

const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const TOWEL = { item: 'towel', sourceId: 'toilet.wardrobe.towel' } as const;
const BRUSH = { item: 'toothbrush', sourceId: 'toilet.washCabinet.toothbrush' } as const;
const FULL: Inventory = { slots: [PLATE, { item: 'apple' }, { item: 'mug' }, TOWEL], selected: 1 };

function start(data: Parameters<typeof openCombinedGame>[0]) {
  const game = openCombinedGame(data);
  if (data.language !== undefined) {
    const getItem = game.device.localStorage.getItem;
    vi.spyOn(game.device.localStorage, 'getItem').mockImplementation((key) => key === 'gladius.language' ? data.language ?? 'en' : getItem(key));
  }
  for (const [key, value] of Object.entries(game.device)) vi.stubGlobal(key, value);
  game.start();
  return game;
}

function brushHand(game: ReturnType<typeof start>) {
  const part = STORED_PARTS.find((part) => String(part) === 'toothbrush');
  assert(part !== undefined, 'the storage catalogue supplies the toothbrush source');
  const source = handPlace(part, game.window.width, game.window.height);
  for (let step = 0; step < 300; step += 1) {
    const hand = game.shown().find((node) => node.kind === 'circle' && node.interactive && Math.hypot(node.x - source.x, node.y - source.y) < 1);
    if (hand !== undefined) return hand;
    const middle = game.body().x + (0.5 - game.body().originX) * game.body().displayWidth;
    game.holdKey(middle < source.x ? 'ArrowRight' : 'ArrowLeft', 40);
  }
  assert.fail('the nearby toothbrush pickup and explicit return hand must be reachable');
}

afterEach(() => { vi.restoreAllMocks(); vi.clearAllMocks(); vi.unstubAllGlobals(); });

describe('household scene interactions', () => {
  it('takes and explicitly returns the cabinet toothbrush while another slot stays selected', () => {
    const game = start({ room: 'toilet', from: 'bedroom', inventory: { slots: [PLATE, undefined, undefined, undefined], selected: 0 } });
    game.use('washCabinet');
    game.tap(brushHand(game));
    expect(game.checkpoint()).toEqual({ slots: [PLATE, BRUSH, null, null], selected: 1 });
    const slot = inventoryLayout(game.window.width, game.window.height)[0]; assert(slot !== undefined);
    game.tap({ x: slot.x + slot.width / 2, y: slot.y + slot.height / 2 });
    game.tap(brushHand(game));
    expect(game.checkpoint()).toMatchObject({ slots: [PLATE, null, null, null], selected: 0 });
    game.key('Space'); game.key('Space', 'keyup');
    expect(game.checkpoint()).toEqual({ slots: [PLATE, BRUSH, null, null], selected: 1 });
    game.text('Brush teeth'); game.run(2999);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, BRUSH, null, null], selected: 1, using: { slot: 1, elapsedMs: 2999, kind: 'brush' } });
    game.run(1);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, BRUSH, null, null], selected: 1 });
  });

  it('refuses a full toothbrush pickup with the chosen-language notice and preserves the source', () => {
    const game = start({ room: 'toilet', from: 'bedroom', inventory: FULL, language: 'uk' });
    game.use('washCabinet');
    const source = brushHand(game);
    game.tap(source);
    expect(showNotice).toHaveBeenCalledWith('inventoryFull');
    expect(game.words().some((text) => text.includes(TEXTS.uk.inventory.title))).toBe(true);
    expect(TEXTS.uk.notices.inventoryFull).toMatch(/\S/);
    expect(game.checkpoint()).toEqual({ slots: FULL.slots, selected: 1 });
    expect(brushHand(game)).toBe(source);
  });

  it('retries a refused full pickup without duplication and takes the source only after an explicit return', () => {
    const game = start({ room: 'toilet', from: 'bedroom', inventory: FULL });
    game.use('washCabinet');
    for (let attempt = 0; attempt < 2; attempt += 1) game.tap(brushHand(game));
    expect(showNotice).toHaveBeenCalledTimes(2);
    expect(showNotice).toHaveBeenLastCalledWith('inventoryFull');
    expect(game.checkpoint()).toEqual({ slots: FULL.slots, selected: 1 });
    game.use('wardrobe'); game.use('towel');
    game.tap(brushHand(game));
    expect(game.checkpoint()).toEqual({ slots: [PLATE, { item: 'apple' }, { item: 'mug' }, BRUSH], selected: 3 });
  });

  it('resumes the same dry activity through both actual settings and a paused door transition', () => {
    const inventory: Inventory = { slots: [PLATE, undefined, TOWEL, undefined], selected: 2 };
    const game = start({ room: 'toilet', from: 'bedroom', inventory });
    const door = handPlace('leftDoor', game.window.width, game.window.height);
    for (let step = 0; step < 300; step += 1) {
      if (game.shown().some((node) => node.kind === 'circle' && node.interactive && Math.hypot(node.x - door.x, node.y - door.y) < 1)) break;
      const body = game.body();
      game.holdKey(body.x + (0.5 - body.originX) * body.displayWidth < door.x ? 'ArrowRight' : 'ArrowLeft', 40);
    }
    const approached = game.body();
    expect(game.shown().some((node) => node.kind === 'circle' && node.interactive && Math.hypot(node.x - door.x, node.y - door.y) < 1),
      `door reach: door=${door.x}, body=${approached.x}, center=${approached.x + (0.5 - approached.originX) * approached.displayWidth}`)
      .toBe(true);
    game.text('Dry'); game.run(400);
    for (const route of ['settings', 'gameSettings'] as const) {
      game.button(route);
      if (route === 'settings') game.field(0, 'Edited Nika');
      game.run(4000);
      expect(game.checkpoint()).toEqual({ slots: [PLATE, null, TOWEL, null], selected: 2, using: { slot: 2, elapsedMs: 400, kind: 'dry' } });
      game.text(route === 'settings' ? 'Done' : 'Back');
    }
    game.tap(door); game.until(() => game.room() === 'bedroom');
    expect(game.transitions.at(-1)?.data?.inventory).toEqual({ ...inventory, using: { slot: 2, elapsedMs: 400, kind: 'dry' } });
    game.run(1599);
    expect(game.checkpoint()).toMatchObject({ using: { slot: 2, elapsedMs: 1999, kind: 'dry' } });
    game.run(1);
    expect(game.checkpoint()).toEqual({ slots: [PLATE, null, TOWEL, null], selected: 2 });
  });

  it('pauses an unfinished dry activity in the bath and resumes only its remaining active time', () => {
    const game = start({ room: 'toilet', from: 'bedroom', inventory: { slots: [TOWEL, PLATE, undefined, undefined], selected: 0 } });
    game.use('bath'); game.use('bath');
    game.text('Dry'); game.run(400); game.use('bath'); game.run(4000);
    expect(game.checkpoint()).toEqual({ slots: [TOWEL, PLATE, null, null], selected: 0, using: { slot: 0, elapsedMs: 400, kind: 'dry' } });
    game.use('bath'); game.run(1600);
    expect(game.checkpoint()).toEqual({ slots: [TOWEL, PLATE, null, null], selected: 0 });
  });

  it('keeps live household use and source ownership when every device save refuses', () => {
    const game = start({ room: 'toilet', from: 'bedroom', inventory: { slots: [TOWEL, PLATE, undefined, undefined], selected: 0 } });
    game.refuseSaves();
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    game.text('Dry'); game.run(400);
    game.button('gameSettings'); game.run(4000); game.text('Back'); game.run(1600);
    expect(game.refusedWrites()).toBeGreaterThan(0);
    game.use('leftDoor'); game.run(1000);
    expect(game.transitions.at(-1)?.data?.inventory).toEqual({ slots: [TOWEL, PLATE, undefined, undefined], selected: 0 });
  });
});

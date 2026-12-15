import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { WATER_BOTTLE } from '../../assets';
import type { Inventory } from '../../inventory';
import { loadInventory, saveInventory } from '../../inventory-memory';
import { onNotice } from '../../notices';
import { inventoryLayout } from '../../scenes/inventory-bar';
import { shopLayout } from '../../scenes/shop';
import { TEXTS } from '../../texts';
import { SchoolGame } from '../school98/runtime';
import { aperture, checkout, device, enter, FULL, GAP, HOME_APPLE, HOME_SOAP, walk } from './runtime';

vi.mock('phaser', () => ({
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Scene: class {},
}));

const GOODS = [
  { name: 'water', label: 'Water', entry: { item: 'waterBottle', sourceId: 'varketiliShop.water', remainingSips: 12 } },
  { name: 'apple', label: 'Apple', entry: { item: 'apple', sourceId: 'varketiliShop.apple' } },
  { name: 'cookies', label: 'Cookies', entry: { item: 'cookies', sourceId: 'varketiliShop.cookies' } },
  { name: 'soap', label: 'Soap', entry: { item: 'soap', sourceId: 'varketiliShop.soap' } },
] as const;
const WATER = { item: 'waterBottle', sourceId: 'varketiliShop.water', remainingSips: 5 } as const;
const SHOP_SOAP = { item: 'soap', sourceId: 'varketiliShop.soap' } as const;
const notices: string[] = [];
onNotice((notice) => { if (notice !== undefined) notices.push(notice); });

beforeEach(() => { device(); notices.length = 0; });
afterEach(() => { vi.unstubAllGlobals(); });

describe('Varketili shop', () => {
  it.each([false, true])('returns to the original street for visitor=%s', (visitor) => {
    const game = enter(GAP, visitor);
    game.use('leftDoor');
    expect(game.data.room).toBe(visitor ? 'varketiliStreet' : 'street');
    expect(game.data.inventory).toEqual(GAP);
    expect(game.opened.filter((room) => String(room) === 'varketiliShop')).toHaveLength(1);
  });

  it('refuses a distant shop aperture tap with comeCloser', () => {
    const game = new SchoolGame({ room: 'street', from: 'ground', kimonoOn: true }, undefined, { homeStop: 'varketili' });
    game.resize({ width: 800, height: 600 });
    walk(game, () => aperture(game), true);
    game.tapPoint(aperture(game));
    expect(notices).toContain('comeCloser');
    expect(game.data.room).toBe('street');
    expect(game.opened).toEqual([]);
  });

  it.each(GOODS)('buys $name into the first free slot and selects it', ({ entry, label }) => {
    const game = enter();
    checkout(game);
    game.tap(new RegExp(`^${label}$`));
    game.tap(/^Buy$/);
    expect(loadInventory()).toEqual({ slots: [entry, HOME_APPLE, undefined, undefined], selected: 0 });
    expect(game.canTap(/^Buy$/)).toBe(false);
    expect(game.shown().some((node) => node.kind === 'image' && node.visible
      && (entry.item === 'waterBottle' ? node.key.replace(/^room-/, '') === WATER_BOTTLE.key : node.key.includes(entry.item)))).toBe(true);
  });

  it('retired Buy callbacks cannot duplicate or return any purchased SKU', () => {
    for (const { entry, label } of GOODS) {
      device();
      const game = enter();
      checkout(game);
      game.tap(new RegExp(`^${label}$`));
      const buy = game.shown().find((node) => node.kind === 'text' && node.text === 'Buy');
      expect(buy, 'checkout must offer explicit confirmation').toBeDefined();
      const target = game.shown().filter((node) => node.interactive && buy !== undefined
        && Math.abs(node.x - buy.x) <= node.displayWidth / 2 && Math.abs(node.y - buy.y) <= node.displayHeight / 2).at(-1);
      expect(target).toBeDefined();
      game.tap(/^Buy$/);
      for (let replay = 0; replay < 3; replay += 1) {
        for (const listener of target?.listeners.filter(({ event }) => event === 'pointerdown' || event === 'pointerup') ?? []) {
          listener.handler.call(listener.context, { id: 1, pointerId: 11 });
        }
      }
      expect(loadInventory()).toEqual({ slots: [entry, HOME_APPLE, undefined, undefined], selected: 0 });
      checkout(game);
      game.tap(new RegExp(`^${label}$`));
      expect(game.canTap(/^Return$/)).toBe(true);
      expect(game.canTap(/^Buy$/)).toBe(false);
      if (entry.item === 'waterBottle') {
        game.tap(/^Return$/);
        expect(notices).toContain('waterReturnRefused');
        expect(loadInventory()).toEqual({ slots: [entry, HOME_APPLE, undefined, undefined], selected: 0 });
      }
    }
  });

  it('refuses a full purchase without changing possessions or availability', () => {
    device(FULL);
    const game = enter(FULL);
    checkout(game);
    game.tap(/^Water$/);
    game.tap(/^Buy$/);
    expect(notices).toContain('inventoryFull');
    expect(loadInventory()).toEqual(FULL);
    expect(game.canTap(/^Return$/)).toBe(false);
    if (!game.canTap(/^Buy$/)) checkout(game);
    game.tap(/^Water$/);
    expect(game.canTap(/^Buy$/)).toBe(true);
  });

  it('refuses a purchase while food is in use without replacing that portion', () => {
    device(GAP);
    const game = enter();
    checkout(game);
    game.tap(/^Close$/);
    game.tap(new RegExp(`^${TEXTS.en.inventory.eat}$`));
    const counter = shopLayout(800, 600).shopCounter;
    game.tapPoint({ x: counter.x + counter.width / 2, y: counter.y + counter.height / 2 });
    if (game.canTap(/^Close$/)) {
      game.tap(/^Water$/);
      game.tap(/^Buy$/);
    }
    expect(notices).toContain('inventoryBusy');
    expect(loadInventory()).toEqual({ ...GAP, using: { slot: 1, elapsedMs: 0 } });
  });

  it('returns only shop soap while a household apple remains selected', () => {
    const initial: Inventory = { slots: [SHOP_SOAP, HOME_APPLE, HOME_SOAP, undefined], selected: 1 };
    device(initial);
    expect(loadInventory(), 'recognized possessions must exist before an explicit return').toEqual(initial);
    const game = enter(initial);
    checkout(game);
    game.tap(/^Soap$/);
    expect(game.canTap(/^Return$/)).toBe(true);
    game.tap(/^Return$/);
    expect(loadInventory()).toEqual({ slots: [undefined, HOME_APPLE, HOME_SOAP, undefined], selected: 1 });
  });

  it('refuses an explicit shop return during unfinished use in another slot', () => {
    const initial: Inventory = { slots: [SHOP_SOAP, HOME_APPLE, undefined, undefined], selected: 1 };
    device(initial);
    const game = enter(initial);
    checkout(game);
    game.tap(/^Close$/);
    game.tap(new RegExp(`^${TEXTS.en.inventory.eat}$`));
    const counter = shopLayout(800, 600).shopCounter;
    game.tapPoint({ x: counter.x + counter.width / 2, y: counter.y + counter.height / 2 });
    if (game.canTap(/^Close$/)) {
      game.tap(/^Soap$/);
      game.tap(/^Return$/);
    }
    expect(notices).toContain('inventoryBusy');
    expect(loadInventory()).toEqual({ ...initial, using: { slot: 1, elapsedMs: 0 } });
  });

  it('reloads shop goods with their exact slots and selection', () => {
    device({ slots: [null, HOME_APPLE, WATER, SHOP_SOAP], selected: 2 });
    const inventory = loadInventory();
    expect(inventory).toEqual({ slots: [undefined, HOME_APPLE, WATER, SHOP_SOAP], selected: 2 });
    saveInventory(inventory);
    expect(loadInventory()).toEqual(inventory);
  });

  it('rejects mismatched and duplicate shop sources while retaining valid water', () => {
    const records = device({ slots: [WATER, WATER, { item: 'apple', sourceId: 'varketiliShop.soap' }, HOME_APPLE], selected: 0 });
    const original = records.get('gladius.inventory');
    expect(loadInventory()).toEqual({ slots: [WATER, undefined, undefined, HOME_APPLE], selected: 0 });
    expect(records.get('gladius.inventory')).toBe(original);
  });

  it('keeps existing water unchanged when buying and returning soap', () => {
    device({ slots: [WATER, HOME_APPLE, null, null], selected: 0 });
    const inventory = loadInventory();
    expect(inventory.slots[0]).toEqual(WATER);
    const game = enter(inventory);
    checkout(game);
    game.tap(/^Soap$/);
    game.tap(/^Buy$/);
    expect(loadInventory()).toEqual({ slots: [WATER, HOME_APPLE, SHOP_SOAP, undefined], selected: 2 });
    const slot = inventoryLayout(800, 600)[0];
    expect(slot).toBeDefined();
    if (slot === undefined) return;
    game.tapPoint({ x: slot.x + slot.width / 2, y: slot.y + slot.height / 2 });
    checkout(game);
    game.tap(/^Soap$/);
    game.tap(/^Return$/);
    expect(loadInventory()).toEqual({ slots: [WATER, HOME_APPLE, undefined, undefined], selected: 0 });
  });

  it('keeps owned water unchanged when another purchase is refused as full', () => {
    device({ slots: [WATER, HOME_APPLE, HOME_SOAP, { item: 'burger' }], selected: 0 });
    const inventory = loadInventory();
    expect(inventory.slots[0]).toEqual(WATER);
    const game = enter(inventory);
    checkout(game);
    game.tap(/^Cookies$/);
    game.tap(/^Buy$/);
    expect(notices).toContain('inventoryFull');
    expect(loadInventory()).toEqual(inventory);
  });
});

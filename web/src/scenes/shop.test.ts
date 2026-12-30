import { buttonLayout, type RoomName } from './training';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WATER_BOTTLE, SIGHTS } from '../assets';
import { type Inventory, drinkWater, refillWaterBottle, returnItem, takeItem } from '../inventory';
import { loadInventory, saveInventory } from '../inventory-memory';
import { onNotice, type Notice } from '../notices';
import { inventoryLayout } from './inventory-bar';
import { shopLayout } from './shop';
import { TEXTS } from '../texts';
import { SchoolGame } from '../test-support/school-harness';
import { ITEM_SOURCES, matchesItemSource } from '../item-sources';
import { EATING_MS } from '../mcdonalds-order';
import { pushUpButtonPlace } from './club';
import { clockStripHeight } from './clock-place';
import type { Box } from './room-geometry';
import { SHOP_ITEMS, shoppingCatalogueLayout } from './shopping';
import { boundsOf, FakeRunGame, FRAME_MS, type Shown, stubEnglishStorage } from '../test-support/run-game';

const sceneRuntime = vi.hoisted(() => ({ scene: undefined as unknown, scenes: [] as object[] }));
vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Input: { Events: { POINTER_DOWN: 'pointerdown', POINTER_UP: 'pointerup', GAMEOBJECT_DOWN: 'gameobjectdown', GAMEOBJECT_UP: 'gameobjectup' } },
  Sound: { Events: { COMPLETE: 'complete' } },
  Math: { Clamp: (value: number, min: number, max: number) => Math.min(Math.max(value, min), max) },
  Scene: class { constructor(_config?: unknown) { sceneRuntime.scene = this; sceneRuntime.scenes.push(this); } },
}));



const HOME_APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const HOME_SOAP = { item: 'soap', sourceId: 'toilet.washCabinet.soap' } as const;
const HOME_MUG = { item: 'mug', sourceId: 'kitchen.baseCabinet.mug' } as const;
const GAP: Inventory = { slots: [undefined, HOME_APPLE, undefined, undefined], selected: 1 };
const FULL: Inventory = { slots: [HOME_APPLE, HOME_SOAP, HOME_MUG, { item: 'burger' }], selected: 2 };

function aperture(game: SchoolGame): { readonly x: number; readonly y: number } {
  const facades = game.shown().filter((node) => node.kind === 'image'
    && ['shop-building', 'shop-building-open'].includes(node.key.replace(/^room-/, '')));
  expect(facades, 'one actual projected shop facade must identify the entrance').toHaveLength(1);
  const facade = facades[0];
  if (facade === undefined) return expect.fail('the shop facade must exist');
  return {
    x: facade.x - facade.originX * facade.displayWidth + 230 * facade.displayWidth / 460,
    y: facade.y - facade.originY * facade.displayHeight + 190 * facade.displayHeight / 280,
  };
}

function device(record: unknown = { slots: [] }): Map<string, string> {
  const records = new Map([['gladius.language', 'en'], ['gladius.inventory', JSON.stringify(record)]]);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => records.get(key) ?? null,
    setItem: (key: string, value: string) => { records.set(key, value); },
  });
  return records;
}

function walk(game: SchoolGame, target: () => { readonly x: number; readonly y: number }, visibleOnly = false): void {
  for (let step = 0; step < 1_200; step += 1) {
    const body = game.shown().find((node) => node.kind === 'image' && /^room-(boy|girl)(-moving-(front|side))?$/.test(node.key));
    expect(body, 'the real scene must draw its player').toBeDefined();
    if (body === undefined) return;
    const center = body.x + (0.5 - body.originX) * body.displayWidth;
    const { x, y } = target();
    const visible = x > 30 && x < game.scale.width - 30 && y > 0 && y < game.scale.height;
    if (visible && (visibleOnly || Math.abs(x - center) < 12 * Math.min(game.scale.width / 800, game.scale.height / 600))) return;
    const point = buttonLayout(game.scale.width, game.scale.height)[x < center ? 'left' : 'right'];
    const arrow = game.shown().find((node) => node.kind === 'circle' && node.interactive && node.x === point.x && node.y === point.y);
    expect(arrow, 'ordinary movement must remain available outside the catalogue').toBeDefined();
    for (const listener of arrow?.listeners.filter(({ event }) => event === 'pointerdown') ?? []) {
      listener.handler.call(listener.context, { id: 1, pointerId: 11 });
    }
    game.run(40);
    for (const listener of arrow?.listeners.filter(({ event }) => event === 'pointerup' || event === 'pointerout') ?? []) {
      listener.handler.call(listener.context, { id: 1, pointerId: 11 });
    }
  }
  expect.fail('ordinary movement did not reach the current projected shop target');
}

function enter(inventory: Inventory = GAP, visitor = false): SchoolGame {
  const game = new SchoolGame({ room: visitor ? 'varketili' : 'street', from: visitor ? 'firstTrain' : 'ground', kimonoOn: true, inventory }, undefined,
    { homeStop: visitor ? 'isani' : 'varketili' });
  game.resize({ width: 800, height: 600 });
  if (visitor) {
    game.use('leftDoor');
    expect(game.data.room).toBe('varketiliStreet');
  }
  walk(game, () => aperture(game));
  game.tapPoint(aperture(game));
  game.until(() => String(game.data.room) === 'varketiliShop');
  expect(game.data.room).toBe('varketiliShop');
  return game;
}

function checkout(game: SchoolGame): void {
  const counter = shopLayout(game.scale.width, game.scale.height).shopCounter;
  walk(game, () => ({ x: counter.x + counter.width / 2, y: counter.y + counter.height / 2 }));
  // the hand of the counter, which moves off the attack and defense buttons where they cover the counter
  game.tapPoint(game.handAt('shopCounter'));
}

describe('shop', () => {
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
    game.tapPoint(game.handAt('shopCounter'));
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
    game.tapPoint(game.handAt('shopCounter'));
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

  it('AC2 leads back to the home street after a full refusal and Close', () => {
    // Phaser 4.2.1 destroys the display list on SHUTDOWN before the scene's own shutdown listeners run; a destroyed object has
    // no scene, so its input methods read scene.sys and throw. The fake scene harness skips that step, so the test applies it.
    const shutDownLikePhaser = (target: SchoolGame): void => {
      type Input = { readonly sys: { readonly input: { readonly enable: (object: object) => void; readonly disable: (object: object) => void } } };
      type Listener = { readonly handler: () => void; readonly context: unknown; readonly once: boolean };
      const room = (target as unknown as { readonly room: { readonly objects: object[]; readonly listeners: Map<string, Listener[]> } }).room;
      const destroyDisplayList = (): void => {
        for (const object of room.objects) {
          (object as { readonly destroy: () => void }).destroy();
          Object.assign(object, {
            scene: undefined, active: false, isDestroyed: true, destroy: () => undefined,
            setInteractive(this: { readonly scene: Input }) { this.scene.sys.input.enable(this); return this; },
            disableInteractive(this: { readonly scene: Input }) { this.scene.sys.input.disable(this); return this; },
          });
        }
      };
      room.listeners.set('shutdown', [{ handler: destroyDisplayList, context: undefined, once: true }, ...(room.listeners.get('shutdown') ?? [])]);
    };
    device(FULL);
    const game = enter(FULL, false);
    checkout(game);
    game.tap(/^Water$/);
    game.tap(/^Buy$/);
    expect(notices).toContain('inventoryFull');
    if (game.canTap(/^Close$/)) game.tap(/^Close$/);
    expect(game.canTap(/^Buy$/), 'Close closes the catalogue').toBe(false);
    shutDownLikePhaser(game);
    expect(() => game.use('leftDoor'), 'the shop scene must shut down without an error').not.toThrow();
    expect(game.data.room).toBe('street');
    expect(game.data.inventory).toEqual(FULL);
  });

  it('AC2 leads back to the visitor street after a full refusal and Close', () => {
    // Phaser 4.2.1 destroys the display list on SHUTDOWN before the scene's own shutdown listeners run; a destroyed object has
    // no scene, so its input methods read scene.sys and throw. The fake scene harness skips that step, so the test applies it.
    const shutDownLikePhaser = (target: SchoolGame): void => {
      type Input = { readonly sys: { readonly input: { readonly enable: (object: object) => void; readonly disable: (object: object) => void } } };
      type Listener = { readonly handler: () => void; readonly context: unknown; readonly once: boolean };
      const room = (target as unknown as { readonly room: { readonly objects: object[]; readonly listeners: Map<string, Listener[]> } }).room;
      const destroyDisplayList = (): void => {
        for (const object of room.objects) {
          (object as { readonly destroy: () => void }).destroy();
          Object.assign(object, {
            scene: undefined, active: false, isDestroyed: true, destroy: () => undefined,
            setInteractive(this: { readonly scene: Input }) { this.scene.sys.input.enable(this); return this; },
            disableInteractive(this: { readonly scene: Input }) { this.scene.sys.input.disable(this); return this; },
          });
        }
      };
      room.listeners.set('shutdown', [{ handler: destroyDisplayList, context: undefined, once: true }, ...(room.listeners.get('shutdown') ?? [])]);
    };
    device(FULL);
    const game = enter(FULL, true);
    checkout(game);
    game.tap(/^Water$/);
    game.tap(/^Buy$/);
    expect(notices).toContain('inventoryFull');
    if (game.canTap(/^Close$/)) game.tap(/^Close$/);
    expect(game.canTap(/^Buy$/), 'Close closes the catalogue').toBe(false);
    shutDownLikePhaser(game);
    expect(() => game.use('leftDoor'), 'the shop scene must shut down without an error').not.toThrow();
    expect(game.data.room).toBe('varketiliStreet');
    expect(game.data.inventory).toEqual(FULL);
  });

  it('AC3 owner path: buy until full, try one more, select a slot and leave with the same four items', () => {
    // Phaser 4.2.1 destroys the display list on SHUTDOWN before the scene's own shutdown listeners run; a destroyed object has
    // no scene, so its input methods read scene.sys and throw. The fake scene harness skips that step, so the test applies it.
    const shutDownLikePhaser = (target: SchoolGame): void => {
      type Input = { readonly sys: { readonly input: { readonly enable: (object: object) => void; readonly disable: (object: object) => void } } };
      type Listener = { readonly handler: () => void; readonly context: unknown; readonly once: boolean };
      const room = (target as unknown as { readonly room: { readonly objects: object[]; readonly listeners: Map<string, Listener[]> } }).room;
      const destroyDisplayList = (): void => {
        for (const object of room.objects) {
          (object as { readonly destroy: () => void }).destroy();
          Object.assign(object, {
            scene: undefined, active: false, isDestroyed: true, destroy: () => undefined,
            setInteractive(this: { readonly scene: Input }) { this.scene.sys.input.enable(this); return this; },
            disableInteractive(this: { readonly scene: Input }) { this.scene.sys.input.disable(this); return this; },
          });
        }
      };
      room.listeners.set('shutdown', [{ handler: destroyDisplayList, context: undefined, once: true }, ...(room.listeners.get('shutdown') ?? [])]);
    };
    const start: Inventory = { slots: [HOME_MUG, undefined, undefined, undefined], selected: 0 };
    const full: Inventory = { slots: [HOME_MUG, GOODS[0].entry, GOODS[1].entry, GOODS[2].entry], selected: 0 };
    device(start);
    const game = enter(start);
    for (const label of ['Water', 'Apple', 'Cookies']) {
      checkout(game);
      game.tap(new RegExp(`^${label}$`));
      game.tap(/^Buy$/);
    }
    expect(loadInventory().slots.every((entry) => entry !== undefined), 'three purchases fill the bag').toBe(true);
    for (let attempt = 0; attempt < 1; attempt += 1) {
      checkout(game);
      game.tap(/^Soap$/);
      game.tap(/^Buy$/);
      if (game.canTap(/^Close$/)) game.tap(/^Close$/);
    }
    expect(notices.filter((notice) => notice === 'inventoryFull')).toHaveLength(1);
    const slot = inventoryLayout(game.scale.width, game.scale.height)[0];
    if (slot === undefined) return expect.fail('slot 1 must be drawn');
    game.tapPoint({ x: slot.x + slot.width / 2, y: slot.y + slot.height / 2 });
    shutDownLikePhaser(game);
    expect(() => game.use('leftDoor'), 'the shop scene must shut down without an error').not.toThrow();
    expect(game.data.room).toBe('street');
    expect(game.data.inventory).toEqual(full);
  });

  it('AC3 repeated refused purchases keep the four items and still let the player leave', () => {
    // Phaser 4.2.1 destroys the display list on SHUTDOWN before the scene's own shutdown listeners run; a destroyed object has
    // no scene, so its input methods read scene.sys and throw. The fake scene harness skips that step, so the test applies it.
    const shutDownLikePhaser = (target: SchoolGame): void => {
      type Input = { readonly sys: { readonly input: { readonly enable: (object: object) => void; readonly disable: (object: object) => void } } };
      type Listener = { readonly handler: () => void; readonly context: unknown; readonly once: boolean };
      const room = (target as unknown as { readonly room: { readonly objects: object[]; readonly listeners: Map<string, Listener[]> } }).room;
      const destroyDisplayList = (): void => {
        for (const object of room.objects) {
          (object as { readonly destroy: () => void }).destroy();
          Object.assign(object, {
            scene: undefined, active: false, isDestroyed: true, destroy: () => undefined,
            setInteractive(this: { readonly scene: Input }) { this.scene.sys.input.enable(this); return this; },
            disableInteractive(this: { readonly scene: Input }) { this.scene.sys.input.disable(this); return this; },
          });
        }
      };
      room.listeners.set('shutdown', [{ handler: destroyDisplayList, context: undefined, once: true }, ...(room.listeners.get('shutdown') ?? [])]);
    };
    const start: Inventory = { slots: [HOME_MUG, undefined, undefined, undefined], selected: 0 };
    const full: Inventory = { slots: [HOME_MUG, GOODS[0].entry, GOODS[1].entry, GOODS[2].entry], selected: 0 };
    device(start);
    const game = enter(start);
    for (const label of ['Water', 'Apple', 'Cookies']) {
      checkout(game);
      game.tap(new RegExp(`^${label}$`));
      game.tap(/^Buy$/);
    }
    expect(loadInventory().slots.every((entry) => entry !== undefined), 'three purchases fill the bag').toBe(true);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      checkout(game);
      game.tap(/^Soap$/);
      game.tap(/^Buy$/);
      if (game.canTap(/^Close$/)) game.tap(/^Close$/);
    }
    expect(notices.filter((notice) => notice === 'inventoryFull')).toHaveLength(3);
    const slot = inventoryLayout(game.scale.width, game.scale.height)[0];
    if (slot === undefined) return expect.fail('slot 1 must be drawn');
    game.tapPoint({ x: slot.x + slot.width / 2, y: slot.y + slot.height / 2 });
    expect(loadInventory()).toEqual(full);
    shutDownLikePhaser(game);
    expect(() => game.use('leftDoor'), 'the shop scene must shut down without an error').not.toThrow();
    expect(game.data.room).toBe('street');
    expect(game.data.inventory).toEqual(full);
  });

  it('AC4 the street responds to movement after leaving the shop', () => {
    // Phaser 4.2.1 destroys the display list on SHUTDOWN before the scene's own shutdown listeners run; a destroyed object has
    // no scene, so its input methods read scene.sys and throw. The fake scene harness skips that step, so the test applies it.
    const shutDownLikePhaser = (target: SchoolGame): void => {
      type Input = { readonly sys: { readonly input: { readonly enable: (object: object) => void; readonly disable: (object: object) => void } } };
      type Listener = { readonly handler: () => void; readonly context: unknown; readonly once: boolean };
      const room = (target as unknown as { readonly room: { readonly objects: object[]; readonly listeners: Map<string, Listener[]> } }).room;
      const destroyDisplayList = (): void => {
        for (const object of room.objects) {
          (object as { readonly destroy: () => void }).destroy();
          Object.assign(object, {
            scene: undefined, active: false, isDestroyed: true, destroy: () => undefined,
            setInteractive(this: { readonly scene: Input }) { this.scene.sys.input.enable(this); return this; },
            disableInteractive(this: { readonly scene: Input }) { this.scene.sys.input.disable(this); return this; },
          });
        }
      };
      room.listeners.set('shutdown', [{ handler: destroyDisplayList, context: undefined, once: true }, ...(room.listeners.get('shutdown') ?? [])]);
    };
    device(FULL);
    const game = enter(FULL, false);
    checkout(game);
    game.tap(/^Water$/);
    game.tap(/^Buy$/);
    expect(notices).toContain('inventoryFull');
    if (game.canTap(/^Close$/)) game.tap(/^Close$/);
    expect(game.canTap(/^Buy$/), 'Close closes the catalogue').toBe(false);
    shutDownLikePhaser(game);
    expect(() => game.use('leftDoor'), 'the shop scene must shut down without an error').not.toThrow();
    expect(game.data.room).toBe('street');
    const playerX = (): number => {
      const body = game.shown().find((node) => node.kind === 'image' && /^room-(boy|girl)(-moving-(front|side))?$/.test(node.key));
      if (body === undefined) return expect.fail('the street must draw its player');
      return body.x + (0.5 - body.originX) * body.displayWidth;
    };
    const before = playerX();
    const point = buttonLayout(game.scale.width, game.scale.height).right;
    const arrow = game.shown().find((node) => node.kind === 'circle' && node.interactive && node.x === point.x && node.y === point.y);
    if (arrow === undefined) return expect.fail('the right arrow must take a touch');
    for (const listener of arrow.listeners.filter(({ event }) => event === 'pointerdown')) listener.handler.call(listener.context, { id: 1, pointerId: 11 });
    game.run(600);
    for (const listener of arrow.listeners.filter(({ event }) => event === 'pointerup')) listener.handler.call(listener.context, { id: 1, pointerId: 11 });
    expect(playerX()).toBeGreaterThan(before);
  });

  it('AC4 the shop opens again and its counter offers the catalogue after leaving', () => {
    // Phaser 4.2.1 destroys the display list on SHUTDOWN before the scene's own shutdown listeners run; a destroyed object has
    // no scene, so its input methods read scene.sys and throw. The fake scene harness skips that step, so the test applies it.
    const shutDownLikePhaser = (target: SchoolGame): void => {
      type Input = { readonly sys: { readonly input: { readonly enable: (object: object) => void; readonly disable: (object: object) => void } } };
      type Listener = { readonly handler: () => void; readonly context: unknown; readonly once: boolean };
      const room = (target as unknown as { readonly room: { readonly objects: object[]; readonly listeners: Map<string, Listener[]> } }).room;
      const destroyDisplayList = (): void => {
        for (const object of room.objects) {
          (object as { readonly destroy: () => void }).destroy();
          Object.assign(object, {
            scene: undefined, active: false, isDestroyed: true, destroy: () => undefined,
            setInteractive(this: { readonly scene: Input }) { this.scene.sys.input.enable(this); return this; },
            disableInteractive(this: { readonly scene: Input }) { this.scene.sys.input.disable(this); return this; },
          });
        }
      };
      room.listeners.set('shutdown', [{ handler: destroyDisplayList, context: undefined, once: true }, ...(room.listeners.get('shutdown') ?? [])]);
    };
    device(FULL);
    const game = enter(FULL, false);
    checkout(game);
    game.tap(/^Water$/);
    game.tap(/^Buy$/);
    expect(notices).toContain('inventoryFull');
    if (game.canTap(/^Close$/)) game.tap(/^Close$/);
    expect(game.canTap(/^Buy$/), 'Close closes the catalogue').toBe(false);
    shutDownLikePhaser(game);
    expect(() => game.use('leftDoor'), 'the shop scene must shut down without an error').not.toThrow();
    expect(game.data.room).toBe('street');
    walk(game, () => aperture(game));
    game.tapPoint(aperture(game));
    game.until(() => String(game.data.room) === 'varketiliShop');
    expect(game.data.room).toBe('varketiliShop');
    checkout(game);
    expect(game.canTap(/^Buy$/)).toBe(true);
  });
});
});

describe('regression', () => {
const WATER = { item: 'waterBottle', sourceId: 'varketiliShop.water', remainingSips: 5 } as const;
const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
const SOAP = { item: 'soap', sourceId: 'toilet.washCabinet.soap' } as const;
const SHOP_SOAP = { item: 'soap', sourceId: 'varketiliShop.soap' } as const;
const TOWEL = { item: 'towel', sourceId: 'toilet.wardrobe.towel' } as const;
const BRUSH = { item: 'toothbrush', sourceId: 'toilet.washCabinet.toothbrush' } as const;

function records(record: unknown): Map<string, string> {
  const stored = new Map([['gladius.inventory', typeof record === 'string' ? record : JSON.stringify(record)]]);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => { stored.set(key, value); },
  });
  return stored;
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('canonical shop source regressions', () => {
  it('accepts only exact shop item-source pairs and preserves household defaults', () => {
    const pairs = [
      ['waterBottle', 'varketiliShop.water'], ['apple', 'varketiliShop.apple'],
      ['cookies', 'varketiliShop.cookies'], ['soap', 'varketiliShop.soap'],
    ] as const;
    for (const [item, source] of pairs) {
      for (const [candidate] of pairs) expect(matchesItemSource(candidate, source)).toBe(candidate === item);
      for (const invalid of [`${source}.extra`, source.replace('varketiliShop.', 'otherShop.'), 'varketiliShop.']) {
        expect(matchesItemSource(item, invalid)).toBe(false);
      }
    }
    expect(ITEM_SOURCES.waterBottle).toBe('kitchen.fridge.waterBottle');
    expect(matchesItemSource('waterBottle', 'kitchen.fridge.waterBottle')).toBe(true);
    expect(matchesItemSource('apple', 'kitchen.fridge.apple')).toBe(true);
    expect(matchesItemSource('cookies', 'bedroom.bedsideTable.cookies')).toBe(true);
    expect(matchesItemSource('soap', 'toilet.washCabinet.soap')).toBe(true);
  });

  it('round trips canonical amounts and the independent kitchen cache without changing slots', () => {
    for (const remainingSips of [0, 1, 5, 12]) {
      const bottle = { ...WATER, remainingSips };
      const stored = records({ slots: [null, bottle, SOAP, null], selected: 1, storedWaterSips: 5 });
      const before = stored.get('gladius.inventory');
      const expected: Inventory = { slots: [undefined, bottle, SOAP, undefined], selected: 1, storedWaterSips: 5 };
      expect(loadInventory()).toEqual(expected);
      expect(stored.get('gladius.inventory')).toBe(before);
      saveInventory(expected);
      expect(JSON.parse(stored.get('gladius.inventory') ?? 'null')).toEqual({
        slots: [null, { item: 'waterBottle', sourceId: 'varketiliShop.water', ...(remainingSips === 0 ? {} : { remainingSips }) }, SOAP, null],
        selected: 1, storedWaterSips: 5,
      });
      expect(loadInventory()).toEqual(expected);
    }
  });

  it('decodes missing and invalid held amounts to zero without refilling or repairing storage', () => {
    for (const amount of ['', ',"remainingSips":null', ',"remainingSips":-1', ',"remainingSips":13', ',"remainingSips":1.5', ',"remainingSips":"12"', ',"remainingSips":1e400']) {
      const raw = `{"slots":[{"item":"waterBottle","sourceId":"varketiliShop.water"${amount}},null,{"item":"apple","sourceId":"kitchen.fridge.apple"},null],"selected":0,"storedWaterSips":5}`;
      const stored = records(raw);
      expect(loadInventory()).toEqual({ slots: [{ ...WATER, remainingSips: 0 }, undefined, APPLE, undefined], selected: 0, storedWaterSips: 5 });
      expect(stored.get('gladius.inventory')).toBe(raw);
    }
  });

  it('rejects alias missing mismatched and unknown sources independently of valid brush use', () => {
    for (const invalid of [
      { item: 'water', sourceId: 'varketiliShop.water' },
      { item: 'waterBottle', remainingSips: 12 },
      { ...WATER, sourceId: 'varketiliShop.apple' },
      { ...WATER, sourceId: 'varketiliShop.water.extra' },
      { item: 'soap', sourceId: 'varketiliShop.water' },
    ]) {
      const stored = records({ slots: [invalid, WATER, BRUSH, null], selected: 2,
        using: { slot: 2, elapsedMs: 500, kind: 'brush' }, storedWaterSips: 5 });
      const before = stored.get('gladius.inventory');
      expect(loadInventory()).toEqual({ slots: [undefined, WATER, BRUSH, undefined], selected: 2,
        using: { slot: 2, elapsedMs: 500, kind: 'brush' }, storedWaterSips: 5 });
      expect(stored.get('gladius.inventory')).toBe(before);
    }
  });

  it('keeps the first exact bottle source and dry progress when a duplicate claims full contents', () => {
    const stored = records({ slots: [WATER, { ...WATER, remainingSips: 12 }, TOWEL, SOAP], selected: 2,
      using: { slot: 2, elapsedMs: 500, kind: 'dry' }, storedWaterSips: 5 });
    const before = stored.get('gladius.inventory');
    expect(loadInventory()).toEqual({ slots: [WATER, undefined, TOWEL, SOAP], selected: 2,
      using: { slot: 2, elapsedMs: 500, kind: 'dry' }, storedWaterSips: 5 });
    expect(stored.get('gladius.inventory')).toBe(before);
  });

  it('takes a complete partial shop entry without consuming the kitchen returned quantity', () => {
    const inventory: Inventory = { slots: [undefined, APPLE, undefined, undefined], selected: 1, storedWaterSips: 3 };
    expect(takeItem(inventory, WATER)).toEqual({ outcome: 'taken',
      inventory: { slots: [WATER, APPLE, undefined, undefined], selected: 0, storedWaterSips: 3 } });
    expect(inventory).toEqual({ slots: [undefined, APPLE, undefined, undefined], selected: 1, storedWaterSips: 3 });
  });

  it('refuses duplicate full and household-busy acquisitions without refilling or replacing state', () => {
    const duplicate: Inventory = { slots: [WATER, APPLE, undefined, undefined], selected: 1, storedWaterSips: 5 };
    const full: Inventory = { slots: [APPLE, SOAP, TOWEL, BRUSH], selected: 2, storedWaterSips: 5 };
    const busy: Inventory = { slots: [WATER, TOWEL, SHOP_SOAP, undefined], selected: 1,
      using: { slot: 1, elapsedMs: 500, kind: 'dry' }, storedWaterSips: 5 };
    for (const [inventory, outcome] of [[duplicate, 'alreadyHeld'], [full, 'full'], [busy, 'busy']] as const) {
      const result = takeItem(inventory, { ...WATER, remainingSips: 12 });
      expect(result.outcome).toBe(outcome);
      expect(result.inventory).toBe(inventory);
    }
    expect(duplicate.slots[0]).toEqual(WATER);
    expect(busy.using).toEqual({ slot: 1, elapsedMs: 500, kind: 'dry' });
  });

  it('returns only ordinary shop soap and refuses every shop-water quantity without changing the cache', () => {
    for (const remainingSips of [0, 5, 12]) {
      const bottle = { ...WATER, remainingSips };
      const inventory: Inventory = { slots: [bottle, SOAP, SHOP_SOAP, APPLE], selected: 1, storedWaterSips: 5 };
      expect(returnItem(inventory, 'varketiliShop.water')).toBe(inventory);
      expect(returnItem(inventory, 'varketiliShop.soap')).toEqual({ slots: [bottle, SOAP, undefined, APPLE], selected: 1, storedWaterSips: 5 });
      expect(inventory.slots).toEqual([bottle, SOAP, SHOP_SOAP, APPLE]);
    }
  });

  it('drinks and explicitly refills one source while retaining the other bottle and selection', () => {
    const kitchen = { item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', remainingSips: 1 } as const;
    const inventory: Inventory = { slots: [kitchen, WATER, SOAP, undefined], selected: 2 };
    const drank = drinkWater(inventory, 1);
    expect(drank).toEqual({ outcome: 'drank', inventory: { slots: [kitchen, { ...WATER, remainingSips: 4 }, SOAP, undefined], selected: 2 } });
    expect(refillWaterBottle(drank.inventory, 1)).toEqual({ slots: [kitchen, { ...WATER, remainingSips: 12 }, SOAP, undefined], selected: 2 });
    expect(inventory.slots[1]).toEqual(WATER);
  });

  it('keeps dry and brush use with shop water through saves and blocked ordinary returns', () => {
    for (const [entry, kind] of [[TOWEL, 'dry'], [BRUSH, 'brush']] as const) {
      const inventory: Inventory = { slots: [WATER, entry, SHOP_SOAP, undefined], selected: 1,
        using: { slot: 1, elapsedMs: 500, kind }, storedWaterSips: 3 };
      records(inventory);
      expect(loadInventory()).toEqual(inventory);
      saveInventory(inventory);
      expect(loadInventory()).toEqual(inventory);
      expect(returnItem(inventory, 'varketiliShop.soap')).toBe(inventory);
      expect(drinkWater(inventory, 0)).toEqual({ outcome: 'busy', inventory });
    }
  });
});
});

describe('shopping', () => {
const notices: Notice[] = [];
onNotice((notice) => {
  if (notice !== undefined) notices.push(notice);
});

const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
const FULL: Inventory = {
  slots: [{ item: 'burger' }, { item: 'fries' }, { item: 'cola' }, { item: 'nuggets' }],
  selected: 2,
};

function mallHand(game: FakeRunGame): Shown | undefined {
  const sight = game.pictures(SIGHTS.isani)[0];
  if (sight === undefined) return undefined;
  const box = boundsOf(sight);
  return game.interactiveHands().find(
    (hand) => hand.x >= box.left && hand.x <= box.left + box.width && hand.y >= box.top && hand.y <= box.top + box.height,
  );
}

function enterIsaniShop(game: FakeRunGame): string {
  game.keyDown('ArrowRight');
  for (let elapsed = 0; elapsed < 12_000 && mallHand(game) === undefined; elapsed += FRAME_MS) {
    game.run(FRAME_MS);
  }
  game.keyUp('ArrowRight');
  const hand = mallHand(game);
  expect(hand, 'nearby shopping centre entrance hand must appear on isaniSight').toBeDefined();
  if (hand !== undefined) {
    game.tapPoint(hand);
    game.run(1_000);
  }
  const shopRoom = game.room ?? '';
  expect(shopRoom, 'tapping the nearby mall hand must enter the shopping centre').not.toBe('isaniSight');
  expect(shopRoom, 'mall entrance must not bounce to isaniStreet').not.toBe('isaniStreet');
  return shopRoom;
}

function findShopChoice(game: FakeRunGame, label: string): Shown | undefined {
  return game
    .texts()
    .filter((item) => item.text.trim() === label && item.y < game.window.height - 65)
    .sort((a, b) => a.y - b.y)[0];
}

function approachShopCounter(game: FakeRunGame): Shown {
  const counterHand = (): Shown | undefined =>
    game.interactiveHands().find((hand) => hand.x > game.window.width * 0.25);

  if (counterHand() === undefined) {
    game.keyDown('ArrowRight');
    for (let elapsed = 0; elapsed < 8_000 && counterHand() === undefined; elapsed += FRAME_MS) {
      game.run(FRAME_MS);
    }
    game.keyUp('ArrowRight');
  }
  const hand = counterHand();
  expect(hand, 'shop interior must expose a nearby counter interaction hand').toBeDefined();
  return hand ?? expect.fail('missing shop counter hand');
}

function closeCatalogueIfOpen(game: FakeRunGame): void {
  const close = game
    .texts()
    .find((item) => (item.text.trim() === '×' || item.text.trim() === TEXTS.en.online.close) && item.y < game.window.height - 65);
  if (close !== undefined) {
    const box = boundsOf(close);
    game.tapPoint({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
    game.run(FRAME_MS);
  }
}

function openCounterAndPick(game: FakeRunGame, item: 'apple' | 'milk'): void {
  const label = TEXTS.en.inventory.items[item];
  if (findShopChoice(game, label) === undefined) {
    const hand = approachShopCounter(game);
    game.tapPoint(hand);
    game.run(FRAME_MS);
  }
  const choice = findShopChoice(game, label);
  expect(choice, `shop catalogue must show localized "${label}" choice`).toBeDefined();
  if (choice === undefined) return;

  const beforeCount = loadInventory().slots.filter((entry) => entry !== undefined).length;
  const beforeNotices = notices.length;
  const box = boundsOf(choice);
  game.tapPoint({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
  game.run(FRAME_MS);

  const afterCount = loadInventory().slots.filter((entry) => entry !== undefined).length;
  if (afterCount === beforeCount && notices.length === beforeNotices) {
    const confirm = game
      .texts()
      .find(
        (text) =>
          text.y < game.window.height - 65 &&
          /^(take|buy|shop|order|get|choose)/i.test(text.text.trim()) &&
          text.text.trim() !== label,
      );
    if (confirm !== undefined) {
      const confirmBox = boundsOf(confirm);
      game.tapPoint({ x: confirmBox.left + confirmBox.width / 2, y: confirmBox.top + confirmBox.height / 2 });
      game.run(FRAME_MS);
    }
  }
}

function startEatingSelected(game: FakeRunGame): void {
  const eatText = game.texts().find((item) => item.text.trim() === TEXTS.en.inventory.eat);
  if (eatText !== undefined) {
    const box = boundsOf(eatText);
    game.tapPoint({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
    game.run(FRAME_MS);
    return;
  }
  const place = pushUpButtonPlace(game.window.width, game.window.height);
  game.tapPoint({ x: place.x, y: place.y });
  game.run(FRAME_MS);
}

function exitShopToIsaniSight(game: FakeRunGame): void {
  closeCatalogueIfOpen(game);
  const exitHand = (): Shown | undefined =>
    game.interactiveHands().find((hand) => hand.x < game.window.width * 0.35);

  if (exitHand() === undefined) {
    game.keyDown('ArrowLeft');
    for (let elapsed = 0; elapsed < 8_000 && exitHand() === undefined; elapsed += FRAME_MS) {
      game.run(FRAME_MS);
    }
    game.keyUp('ArrowLeft');
  }
  const hand = exitHand();
  expect(hand, 'shop interior must expose a nearby exit door hand').toBeDefined();
  if (hand !== undefined) {
    game.tapPoint(hand);
    game.run(1_000);
  }
  expect(game.room, 'leaving the shop must return to isaniSight').toBe('isaniSight');
}

beforeEach(() => {
  vi.useFakeTimers();
  stubEnglishStorage();
  notices.length = 0;
});

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('TECH-161 Isani shopping centre (AC8)', () => {
  it('AC8-happy enters through the nearby mall door, receives apple and milk, returns outside, and eats outside', () => {
    const game = new FakeRunGame({ room: 'isaniSight', from: 'isaniStreet', kimonoOn: true });
    enterIsaniShop(game);

    openCounterAndPick(game, 'apple');
    expect(loadInventory().slots[0], 'apple received as source-less item in slot 0').toEqual({ item: 'apple' });
    expect(loadInventory().slots[1], 'single apple activation grants exactly one portion').toBeUndefined();

    openCounterAndPick(game, 'milk');
    expect(loadInventory().slots[1], 'milk received as source-less item in slot 1').toEqual({ item: 'milk' });
    expect(loadInventory().selected, 'newly received milk is selected').toBe(1);

    exitShopToIsaniSight(game);
    expect(mallHand(game), 'return lands beside the mall entrance outside immediate re-entry reach').toBeUndefined();
    game.run(1_000);
    expect(game.room, 'no automatic re-entry bounce after exiting').toBe('isaniSight');

    expect(game.lastRestartData?.inventory?.slots.slice(0, 2)).toEqual([{ item: 'apple' }, { item: 'milk' }]);
    startEatingSelected(game);
    game.run(EATING_MS + 100);
    expect(loadInventory().slots[1], 'received milk can be consumed outside').toBeUndefined();
    expect(loadInventory().slots[0], 'other received item remains intact').toEqual({ item: 'apple' });
  });

  it('AC8-negative refuses distant mall tap, grants only one portion per activation, and blocks movement behind open catalogue', () => {
    const game = new FakeRunGame({ room: 'isaniSight', from: 'isaniStreet', kimonoOn: true });
    const sight = game.pictures(SIGHTS.isani)[0];
    expect(sight).toBeDefined();
    expect(mallHand(game), 'distant arrival has no mall entrance hand').toBeUndefined();
    if (sight !== undefined) {
      const box = boundsOf(sight);
      game.tapPoint({ x: box.left + box.width * 0.525, y: box.top + box.height * 0.82 });
      game.run(1_000);
    }
    expect(game.room, 'distant tap on mall entrance must not enter shop').toBe('isaniSight');

    enterIsaniShop(game);
    const hand = approachShopCounter(game);
    game.tapPoint(hand);
    game.run(FRAME_MS);
    const appleChoice = findShopChoice(game, TEXTS.en.inventory.items.apple);
    expect(appleChoice, 'counter hand opens the goods catalogue').toBeDefined();

    const posBefore = game.bodyMiddleX();
    game.keyDown('ArrowLeft');
    game.run(200);
    game.keyUp('ArrowLeft');
    expect(game.bodyMiddleX(), 'open shop catalogue blocks hidden movement').toBe(posBefore);

    openCounterAndPick(game, 'apple');
    expect(loadInventory().slots.filter((entry) => entry !== undefined), 'one activation grants strictly one portion').toEqual([{ item: 'apple' }]);
  });
});

describe('TECH-161 shopping inventory persistence and refusals (AC11)', () => {
  it('AC11-happy preserves existing possessions, shopped goods, and unfinished item use across both settings screens and exit', () => {
    const initial: Inventory = { slots: [PLATE, undefined, undefined, undefined], selected: 0 };
    saveInventory(initial);
    const game = new FakeRunGame({ room: 'isaniSight', from: 'isaniStreet', kimonoOn: true, inventory: initial });
    const shopRoom = enterIsaniShop(game);

    openCounterAndPick(game, 'apple');
    closeCatalogueIfOpen(game);
    startEatingSelected(game);
    game.run(200);

    game.visitSettings('character');
    expect(game.room, 'character settings retains the shop room').toBe(shopRoom);
    expect(loadInventory().slots.slice(0, 2), 'possessions survive character settings').toEqual([PLATE, { item: 'apple' }]);
    expect(loadInventory().using?.slot, 'unfinished item use survives character settings').toBe(1);

    game.visitSettings('game');
    expect(game.room, 'game settings retains the shop room').toBe(shopRoom);
    expect(loadInventory().slots.slice(0, 2), 'possessions survive game settings').toEqual([PLATE, { item: 'apple' }]);
    expect(loadInventory().using?.slot, 'unfinished item use survives game settings').toBe(1);

    exitShopToIsaniSight(game);
    expect(game.lastRestartData?.inventory?.slots.slice(0, 2), 'possessions survive shop exit').toEqual([PLATE, { item: 'apple' }]);
  });

  it('AC11-negative refuses shopping when inventory is full or busy without mutating existing slots', () => {
    saveInventory(FULL);
    const fullGame = new FakeRunGame({ room: 'isaniSight', from: 'isaniStreet', kimonoOn: true, inventory: FULL });
    enterIsaniShop(fullGame);
    openCounterAndPick(fullGame, 'apple');
    expect(notices, 'full inventory shows inventoryFull notice').toContain('inventoryFull');
    exitShopToIsaniSight(fullGame);
    expect(fullGame.lastRestartData?.inventory, 'full inventory remains unmutated on refusal').toEqual(FULL);

    notices.length = 0;
    const withApple: Inventory = { slots: [{ item: 'apple' }, undefined, undefined, undefined], selected: 0 };
    saveInventory(withApple);
    const busyGame = new FakeRunGame({ room: 'isaniSight', from: 'isaniStreet', kimonoOn: true, inventory: withApple });
    enterIsaniShop(busyGame);
    approachShopCounter(busyGame);
    startEatingSelected(busyGame);
    openCounterAndPick(busyGame, 'milk');
    expect(notices, 'active unfinished item use shows inventoryBusy notice').toContain('inventoryBusy');
    expect(loadInventory().slots[1], 'busy refusal does not add milk').toBeUndefined();
    expect(loadInventory().slots[0], 'busy refusal preserves active item').toEqual({ item: 'apple' });
  });
});
});

const REFERENCE_WINDOWS = [[390, 844], [844, 390], [750, 331], [820, 1180], [1180, 820]] as const;

function expectTouchTargetsApart(buttons: readonly [string, Box][], width: number, height: number): void {
  for (const [name, box] of buttons) {
    expect(box.x, `${name} left at ${width}x${height}`).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, `${name} right at ${width}x${height}`).toBeLessThanOrEqual(width);
    expect(box.y, `${name} below the clock at ${width}x${height}`).toBeGreaterThanOrEqual(clockStripHeight(width, height));
    expect(box.y + box.height, `${name} bottom at ${width}x${height}`).toBeLessThanOrEqual(height);
  }
  for (const [index, [name, box]] of buttons.entries()) {
    for (const [other, otherBox] of buttons.slice(index + 1)) {
      const apart = box.x + box.width <= otherBox.x || otherBox.x + otherBox.width <= box.x
        || box.y + box.height <= otherBox.y || otherBox.y + otherBox.height <= box.y;
      expect(apart, `${name} and ${other} overlap at ${width}x${height}`).toBe(true);
    }
  }
}

describe('shopping catalogue in a portrait phone window', () => {
  it('gives every card, Take and Close a touch target of at least 44 x 44 px inside the window', () => {
    const { width, height } = { width: 390, height: 844 };
    const layout = shoppingCatalogueLayout(width, height);
    const buttons: readonly [string, Box][] = [...SHOP_ITEMS.map((item): [string, Box] => [item, layout.cards[item]]), ['take', layout.take], ['close', layout.close]];
    for (const [name, box] of buttons) {
      expect(box.width, `${name} touch width`).toBeGreaterThanOrEqual(44);
      expect(box.height, `${name} touch height`).toBeGreaterThanOrEqual(44);
      expect(box.x, `${name} left`).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, `${name} right`).toBeLessThanOrEqual(width);
      expect(box.y, `${name} below the clock`).toBeGreaterThanOrEqual(clockStripHeight(width, height));
      expect(box.y + box.height, `${name} bottom`).toBeLessThanOrEqual(height);
    }
  });
});

describe('shopping catalogue touch targets', () => {
  it('keeps the card, Take and Close touch targets below the clock and apart at every reference window', () => {
    for (const [width, height] of REFERENCE_WINDOWS) {
      const layout = shoppingCatalogueLayout(width, height);
      const buttons: readonly [string, Box][] = [...SHOP_ITEMS.map((item): [string, Box] => [item, layout.cards[item]]), ['take', layout.take], ['close', layout.close]];
      expectTouchTargetsApart(buttons, width, height);
    }
  });
});

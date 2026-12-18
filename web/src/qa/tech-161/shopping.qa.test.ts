import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SIGHTS } from '../../assets';
import type { Inventory } from '../../inventory';
import { loadInventory, saveInventory } from '../../inventory-memory';
import { EATING_MS } from '../../mcdonalds-order';
import { onNotice, type Notice } from '../../notices';
import { pushUpButtonPlace } from '../../scenes/club';
import { TEXTS } from '../../texts';
import { boundsOf, FakeRunGame, FRAME_MS, type Shown, stubEnglishStorage } from './run-game';

vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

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

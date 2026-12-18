import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { SIGHTS } from '../../assets';
import { type Inventory, WATER_BOTTLE_SIPS } from '../../inventory';
import { loadInventory, saveInventory } from '../../inventory-memory';
import { ITEM_SOURCES } from '../../item-sources';
import { onNotice, type Notice } from '../../notices';
import { TEXTS } from '../../texts';
import { boundsOf, FakeRunGame, FRAME_MS, type Shown, stubEnglishStorage } from './run-game';

vi.mock('phaser', () => ({
  Core: { Events: { BLUR: 'blur' } },
  Scale: { Events: { RESIZE: 'resize' } },
  Scenes: { Events: { SHUTDOWN: 'shutdown' } },
  Scene: class {},
}));

const SAMPLE_MS = 200;
const EXPECTED_RUN_RATIO = 1.75;
const RATIO_PRECISION = 1;

const notices: Notice[] = [];
onNotice((notice) => {
  if (notice !== undefined) notices.push(notice);
});

function tapText(game: FakeRunGame, label: string): void {
  const item = game.texts().find((shown) => shown.text.trim() === label);
  expect(item, `expected visible button text "${label}"`).toBeDefined();
  if (item === undefined) return;
  const box = boundsOf(item);
  game.tapPoint({ x: box.left + box.width / 2, y: box.top + box.height / 2 });
  game.run(FRAME_MS);
}

function mallHand(game: FakeRunGame): Shown | undefined {
  const sight = game.pictures(SIGHTS.isani)[0];
  if (sight === undefined) return undefined;
  const box = boundsOf(sight);
  return game.interactiveHands().find(
    (hand) => hand.x >= box.left && hand.x <= box.left + box.width && hand.y >= box.top && hand.y <= box.top + box.height,
  );
}

function enterIsaniShop(game: FakeRunGame): void {
  game.keyDown('ArrowRight');
  for (let elapsed = 0; elapsed < 12_000 && mallHand(game) === undefined; elapsed += FRAME_MS) {
    game.run(FRAME_MS);
  }
  game.keyUp('ArrowRight');
  const hand = mallHand(game);
  expect(hand, 'nearby Isani shopping centre hand').toBeDefined();
  if (hand !== undefined) {
    game.tapPoint(hand);
    game.run(1_000);
  }
  expect(game.room).toBe('isaniShopping');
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
  expect(hand, 'shop counter hand').toBeDefined();
  return hand ?? expect.fail('missing shop counter hand');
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

describe('TECH-161 merged feature interactions with main', () => {
  it('clears desktop running when opening the phone viewer on a train and leaves no stuck run on close', () => {
    // Fails if openPhone/close forgets clearAllMotion or isBusy ignores phoneMove.
    const withPhone: Inventory = {
      slots: [{ item: 'phone', sourceId: ITEM_SOURCES.phone }, undefined, undefined, undefined],
      selected: 0,
    };
    saveInventory(withPhone);
    const game = new FakeRunGame({ room: 'firstTrain', from: 'varketili', kimonoOn: true, inventory: withPhone });

    const walkStart = game.bodyMiddleX();
    game.keyDown('ArrowRight');
    game.run(SAMPLE_MS);
    game.keyUp('ArrowRight');
    const walk = Math.abs(game.bodyMiddleX() - walkStart);
    expect(walk).toBeGreaterThan(5);

    game.keyDown('ControlLeft');
    const runStart = game.bodyMiddleX();
    game.keyDown('ArrowRight');
    game.run(SAMPLE_MS);
    expect(Math.abs(game.bodyMiddleX() - runStart) / walk, 'running on train before opening phone').toBeCloseTo(
      EXPECTED_RUN_RATIO,
      RATIO_PRECISION,
    );

    tapText(game, TEXTS.en.phone.use);
    expect(game.texts().some(({ text }) => text.trim() === TEXTS.en.bjj.close), 'phone viewer opened').toBe(true);

    const openX = game.bodyMiddleX();
    game.run(SAMPLE_MS);
    expect(game.bodyMiddleX(), 'opening phone stops active Ctrl+Arrow run').toBe(openX);

    game.keyUp('ArrowRight');
    game.keyUp('ControlLeft');
    game.keyDown('ControlLeft');
    game.keyDown('ArrowLeft');
    game.run(SAMPLE_MS);
    expect(game.bodyMiddleX(), 'Ctrl+Arrow cannot move while phone viewer is open').toBe(openX);
    game.keyUp('ArrowLeft');
    game.keyUp('ControlLeft');

    tapText(game, TEXTS.en.bjj.close);
    const closedX = game.bodyMiddleX();
    game.run(SAMPLE_MS);
    expect(game.bodyMiddleX(), 'closing phone viewer leaves no stuck movement').toBe(closedX);
  });

  it('hides water and household actions behind the open Isani shop catalogue and refuses shopping during active towel use', () => {
    // Fails if open Isani shop leaks water/household controls or mutates slots while busy with towel.
    const carried: Inventory = {
      slots: [
        { item: 'towel', sourceId: ITEM_SOURCES.towel },
        { item: 'waterBottle', sourceId: 'kitchen.fridge.waterBottle', remainingSips: WATER_BOTTLE_SIPS },
        undefined,
        undefined,
      ],
      selected: 1,
    };
    saveInventory(carried);
    const game = new FakeRunGame({ room: 'isaniSight', from: 'isaniStreet', kimonoOn: true, inventory: carried });
    enterIsaniShop(game);
    const hand = approachShopCounter(game);
    expect(game.texts().some(({ text }) => text.trim() === TEXTS.en.inventory.drink), 'drink action visible before opening shop').toBe(true);

    game.tapPoint(hand);
    game.run(FRAME_MS);
    expect(game.texts().some(({ text }) => text.trim() === TEXTS.en.inventory.drink), 'open shop catalogue hides water drink action').toBe(false);
    tapText(game, '×');

    const withTowelSelected: Inventory = { ...loadInventory(), selected: 0 };
    saveInventory(withTowelSelected);
    const busyGame = new FakeRunGame({ room: 'isaniSight', from: 'isaniStreet', kimonoOn: true, inventory: withTowelSelected });
    enterIsaniShop(busyGame);
    const busyHand = approachShopCounter(busyGame);
    tapText(busyGame, TEXTS.en.inventory.dry);
    expect(loadInventory().using?.kind, 'towel drying started').toBe('dry');

    busyGame.tapPoint(busyHand);
    busyGame.run(FRAME_MS);
    tapText(busyGame, TEXTS.en.inventory.items.apple);
    tapText(busyGame, TEXTS.en.shop.take);
    expect(notices, 'active towel use refuses shopping with inventoryBusy').toContain('inventoryBusy');
    expect(loadInventory().slots[2], 'busy refusal does not add apple').toBeUndefined();
    expect(loadInventory().slots[0]?.item, 'busy refusal preserves towel').toBe('towel');
  });
});

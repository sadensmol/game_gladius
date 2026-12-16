import { assert, expect, vi } from 'vitest';

import type { InventorySlot } from '../../inventory';
import { loadInventory } from '../../inventory-memory';
import { inventoryLayout } from '../../scenes/inventory-bar';
import { startActualGame } from '../inventory/actual-integration-game';

export const PHONE = { item: 'phone', sourceId: 'bedroom.bedsideTable.phone' } as const;
export const COOKIES = { item: 'cookies', sourceId: 'bedroom.bedsideTable.cookies' } as const;
export const PLATE = { item: 'plate', sourceId: 'kitchen.wallCabinet.plate' } as const;
export const APPLE = { item: 'apple', sourceId: 'kitchen.fridge.apple' } as const;
export type Game = ReturnType<typeof startActualGame>;

export function readSaved(record: unknown) {
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(record) });
  return loadInventory();
}

export function ride(data: Parameters<typeof startActualGame>[0] = {}) {
  const inventory = readSaved({ slots: [PLATE, null, PHONE, null], selected: 2 });
  return startActualGame({ room: 'firstTrain', from: 'varketili', inventory, ...data });
}

export function slot(game: Game, index: InventorySlot): void {
  const box = inventoryLayout(game.window.width, game.window.height)[index];
  assert(box !== undefined);
  game.tap({ x: box.x + box.width / 2, y: box.y + box.height / 2 });
}

export function bedsidePhone(game: Game) {
  const phone = game.pictures('room-phone').find((node) => node.depth !== game.body().depth);
  assert(phone !== undefined, 'the actual open bedside table supplies a phone picture');
  const point = { x: phone.x + (0.5 - phone.originX) * phone.displayWidth, y: phone.y + (0.5 - phone.originY) * phone.displayHeight };
  for (let step = 0; step < 300; step += 1) {
    const hand = game.shown().find((node) => node.kind === 'circle' && node.interactive && Math.hypot(node.x - point.x, node.y - point.y) < 1);
    if (hand !== undefined) return { phone, point, hand };
    const body = game.body();
    game.holdKey(body.x + (0.5 - body.originX) * body.displayWidth < point.x ? 'ArrowRight' : 'ArrowLeft', 40);
  }
  expect.fail('the phone has its own reachable nearby hand');
}
